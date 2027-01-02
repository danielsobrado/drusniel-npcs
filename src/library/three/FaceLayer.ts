import { usesAnatomy } from '../NpcRecipe';
import { correctives, type Corrective } from './correctives';
import { boneIndex } from '../rig/bones';
import { evalHipRbf, evalShoulderRbf } from '../rig/rbfPose';
import { clamp, smooth, type Quat } from '../vec';
import art from '../../config/appearance.generated.json';
import { braidShift, followThrough } from '../motion/secondary';
import { applyMorphAtlas, createActiveMorphState, createMorphAtlas, setActiveMorphs, type ActiveMorphState, type MorphAtlas } from './morphTexture';
import { normalPatch } from './faceNormals';
import * as THREE from 'three/webgpu';
import { NPC_MOODS, closureShift, moodShift, type FaceShift, type NpcMood } from '../body/faceField';
import { portraitComboShift, type PortraitCombo } from '../body/portraitShift';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';

/** Faces somebody makes: pulls on the vertices of the head, added up where it is drawn from. Nothing is copied until the first one. */
export class FaceLayer {
  /** How far each face is made now, from 0 to 1. */
  public readonly weights = new Map<NpcMood, number>();
  private readonly shifts = new Map<NpcMood | 'blink' | 'tied' | Corrective | PortraitCombo, FaceShift>();
  private readonly drives=new Map<string,number>();
  private readonly combos = new Map<PortraitCombo, number>();
  private rightBlink=0;
  private blink = 0;
  private dirty = false;
  public respond(turns:Float32Array,air:number|null,pupil:number,right:number,aperture=0,eyePitch=0):void {
    if (!this.drives.size) return;
    const setDrive = (key: string, value: number) => {
      const prev = this.drives.get(key) ?? 0;
      if (Math.abs(prev - value) > 1e-4) {
        this.drives.set(key, value);
        this.dirty = true;
      }
    };
    const bend=(name:string)=>2*Math.acos(clamp(Math.abs(turns[boneIndex(name)*4+3]!),0,1))*180/Math.PI;
    setDrive('air',air===null?0:Math.sin(air));
    setDrive('abdomen',air===null?0:Math.sin(air-Math.PI*.24));
    setDrive('pupil',pupil-1);
    if (Math.abs(this.rightBlink - right) > 1e-4) {
      this.rightBlink = right;
      this.dirty = true;
    }
    const quatOf = (name: string): Quat => {
      const i = boneIndex(name) * 4;
      return [turns[i]!, turns[i + 1]!, turns[i + 2]!, turns[i + 3]!];
    };
    for(const side of ['Left','Right'] as const) {
      const prefix=side==='Left'?'left':'right';
      const elbow = bend(side + 'ForeArm');
      setDrive(prefix+'Arm',smooth(20,105,elbow));
      setDrive(prefix+'Elbow',smooth(35,115,elbow));
      setDrive(prefix+'Shoulder',evalShoulderRbf(quatOf(side+'Arm'),side));
      if (this.dna.body.form) continue;
      setDrive(prefix+'Calf',smooth(0,35,bend(side+'Foot')));
      setDrive(prefix+'Hip',evalHipRbf(quatOf(side+'UpLeg'),side));
      setDrive(prefix+'Knee',smooth(30,110,bend(side+'Leg')));
    }
    // Coupled portrait combos: open x ring mouth funnel and gaze-driven eyelid follow.
    if (usesAnatomy(this.dna.appearance?.revision) && this.mesh.level === 'near') {
      const setCombo = (key: PortraitCombo, value: number) => {
        const clamped = clamp(value, 0, 1);
        const prev = this.combos.get(key) ?? 0;
        if (Math.abs(prev - clamped) <= 1e-3) return;
        if (clamped > 1e-3 && !this.shifts.has(key)) this.shifts.set(key, portraitComboShift(this.dna, this.mesh, key));
        if (clamped <= 1e-3) this.combos.delete(key);
        else this.combos.set(key, clamped);
        this.dirty = true;
      };
      const round = this.weights.get('round') ?? 0;
      setCombo('openRound', aperture * round);
      const lidFree = 1 - Math.max(this.blink, right);
      setCombo('gazeUp', Math.max(0, eyePitch / 0.45) * lidFree);
      setCombo('gazeDown', Math.max(0, -eyePitch / 0.45) * lidFree);
    }
  }
  private lidVertices?: Set<number>;
  private patch?: ReturnType<typeof normalPatch>;
  private patchSize = 0;

  private swing = 0;
  public apply(changed: boolean, value: number, clip: string, phase: number): void {
    if (this.dna.appearance && this.mesh.level === 'near') {
      if (this.blink !== value || (this.rightBlink>0 && !this.shifts.has("blink"))) {
        if (!this.shifts.has('blink')) {
          const closure = closureShift(this.dna,this.mesh);
          this.shifts.set('blink',closure);
          if (usesAnatomy(this.dna.appearance.revision)) this.lidVertices = new Set(closure.vertices);
        }
        this.blink = value;
        changed = true;
      }
      if (this.shifts.has('tied')) {
        const swing = followThrough(clip,phase,art.motion.braidDamping);
        changed ||= swing !== this.swing;
        this.swing = swing;
      }
    }
    if (changed || this.dirty) {
      this.dirty = false;
      this.pull();
    }
  }

  private lists: { readonly position: THREE.BufferAttribute; readonly normal: THREE.BufferAttribute } | null = null;
  private readonly gpuAtlas?: MorphAtlas;
  private readonly gpuState?: ActiveMorphState;

  public constructor(
    private readonly dna: NpcDna,
    private readonly mesh: NpcMesh,
    private readonly geometry: THREE.BufferGeometry,
    gpuMaterial?: THREE.MeshPhysicalNodeMaterial
  ) {
    if(mesh.tissue) for(const [key,shift] of correctives(dna,mesh)){
      this.shifts.set(key,shift);
      this.drives.set(key,0);
    }
    if (mesh.level === 'near' && mesh.charts.some(chart => chart.role === 'tied')) this.shifts.set('tied',braidShift(mesh));
    if (gpuMaterial && mesh.level === 'near') {
      for (const mood of NPC_MOODS) if (mood !== 'calm') this.shifts.set(mood, moodShift(dna, mesh, mood));
      if (dna.appearance) this.shifts.set('blink', closureShift(dna, mesh));
      if (usesAnatomy(dna.appearance?.revision)) {
        this.shifts.set('openRound', portraitComboShift(dna, mesh, 'openRound'));
        this.shifts.set('gazeUp', portraitComboShift(dna, mesh, 'gazeUp'));
        this.shifts.set('gazeDown', portraitComboShift(dna, mesh, 'gazeDown'));
      }
      this.gpuAtlas = createMorphAtlas(mesh, this.shifts);
      this.gpuState = createActiveMorphState();
      applyMorphAtlas(gpuMaterial, this.gpuAtlas);
    }
  }

  public get morphState(): ActiveMorphState | undefined {
    return this.gpuState;
  }

  public dispose(): void {
    this.gpuAtlas?.dispose();
  }

  /** Goes toward a face by up to `step`. Returns whether anything changed. */
  public toward(mood: NpcMood, strength: number, step: number, round = 0, wide = 0): boolean {
    let changed = false;
    for (const name of NPC_MOODS) {
      const now = this.weights.get(name) ?? 0;
      const speech = name === 'round' ? round : name === 'wide' ? wide : 0;
      const wanted = Math.max(speech, name === mood && name !== 'calm' ? strength : 0);
      if (now === wanted) continue;
      const next = now < wanted ? Math.min(wanted, now + step) : Math.max(wanted, now - step);
      if (next === 0) this.weights.delete(name);
      else this.weights.set(name, next);
      changed = true;
    }
    const sum = (this.weights.get('round') ?? 0) + (this.weights.get('wide') ?? 0);
    if (sum > 1) for (const key of ['round', 'wide'] as const) this.weights.set(key, this.weights.get(key)! / sum);
    if (changed) this.dirty = true;
    return changed;
  }

  private pull(): void {
    const { mesh, geometry } = this;
    if (usesAnatomy(this.dna.appearance?.revision) && mesh.level !== 'near') return;
    // GPU DataArrayTexture path: zero per-frame CPU vertex mutation or normalPatch.
    if (this.gpuAtlas && this.gpuState) {
      const active = new Map<string, number>();
      if (this.swing) active.set('tied', this.swing);
      if (this.blink) active.set('blink', this.blink);
      for (const [k, v] of this.drives) if (v) active.set(k, v);
      for (const [k, v] of this.combos) if (v) active.set(k, v);
      for (const [k, v] of this.weights) if (v) active.set(k, v);
      setActiveMorphs(this.gpuState, this.gpuAtlas, active);
      return;
    }
    if (!this.lists) {
      this.lists = { position: new THREE.BufferAttribute(mesh.position.slice(), 3), normal: new THREE.BufferAttribute(mesh.normal.slice(), 3) };
      for (const [name, list] of Object.entries(this.lists)) geometry.setAttribute(name, list.setUsage(THREE.DynamicDrawUsage));
    }
    for (const mood of this.weights.keys()) if (!this.shifts.has(mood)) this.shifts.set(mood, moodShift(this.dna, mesh, mood));
    const { position, normal } = this.lists;
    let [first, last] = [Infinity, -1];
    const each = (visit: (vertex: number, i: number, shift: FaceShift, share: number) => void): void => this.shifts.forEach((shift, mood) => shift.vertices.forEach((vertex, i) => visit(vertex, i, shift, mood === 'tied' ? this.swing : mood === 'blink' ? (mesh.tissue && mesh.position[vertex*3]!<0 ? this.rightBlink : this.blink) : this.drives.get(mood) ?? this.combos.get(mood as PortraitCombo) ?? this.weights.get(mood as NpcMood) ?? 0)));
    each((vertex) => {
      for (let k = vertex * 3; k < vertex * 3 + 3; k += 1) {
        position.array[k] = mesh.position[k]!;
        normal.array[k] = mesh.normal[k]!;
      }
      first = Math.min(first, vertex);
      last = Math.max(last, vertex);
    });
    each((vertex, i, shift, share) => {
      if (share === 0) return;
      if (this.blink && this.lidVertices?.has(vertex) && shift !== this.shifts.get('blink')) share *= 1-this.blink;
      for (let k = 0; k < 3; k += 1) {
        position.array[vertex * 3 + k]! += shift.position[i * 3 + k]! * share;
        if (!this.dna.appearance || usesAnatomy(this.dna.appearance.revision)) normal.array[vertex * 3 + k]! += shift.normal[i * 3 + k]! * share;
      }
    });
    if (last < 0) return;
    if (this.dna.appearance?.revision === 2 || mesh.tissue) {
      if (!this.patch || this.patchSize !== this.shifts.size) {
        this.patch = normalPatch(mesh,this.shifts.values());
        this.patchSize = this.shifts.size;
      }
      [first,last] = this.patch(position.array, normal.array as Float32Array, !this.drives.size && !this.weights.size && !this.blink && !this.swing);
    }
    for (const list of [position, normal]) {
      list.clearUpdateRanges();
      list.addUpdateRange(first * 3, (last - first + 1) * 3);
      list.needsUpdate = true;
    }
  }
}
