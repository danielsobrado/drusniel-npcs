import { usesAnatomy } from '../NpcRecipe';
import { correctives, type Corrective } from './correctives';
import { boneIndex } from '../rig/bones';
import { clamp,smooth } from '../vec';
import art from '../../config/appearance.generated.json';
import { braidShift, followThrough } from '../motion/secondary';
import { normalPatch } from './faceNormals';
import * as THREE from 'three/webgpu';
import { NPC_MOODS, closureShift, moodShift, type FaceShift, type NpcMood } from '../body/faceField';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';

/** Faces somebody makes: pulls on the vertices of the head, added up where it is drawn from. Nothing is copied until the first one. */
export class FaceLayer {
  /** How far each face is made now, from 0 to 1. */
  public readonly weights = new Map<NpcMood, number>();
  private readonly shifts = new Map<NpcMood | 'blink' | 'tied' | Corrective, FaceShift>();
  private readonly drives=new Map<string,number>();
  private rightBlink=0;
  private blink = 0;
  public respond(turns:Float32Array,air:number|null,pupil:number,right:number):void {
    if (!this.drives.size) return;
    const bend=(name:string)=>2*Math.acos(clamp(Math.abs(turns[boneIndex(name)*4+3]!),0,1))*180/Math.PI;
    this.drives.set('air',air===null?0:Math.sin(air));
    this.drives.set('abdomen',air===null?0:Math.sin(air-Math.PI*.24));
    this.drives.set('pupil',pupil-1);
    this.rightBlink=right;
    for(const side of ['Left','Right']) {
      const prefix=side==='Left'?'left':'right';
      const elbow = bend(side + 'ForeArm');
      this.drives.set(prefix+'Arm',smooth(20,105,elbow));
      this.drives.set(prefix+'Calf',smooth(0,35,bend(side+'Foot')));
      this.drives.set(prefix+'Elbow',smooth(35,115,elbow));
      this.drives.set(prefix+'Shoulder',smooth(25,105,bend(side+'Arm')));
      this.drives.set(prefix+'Hip',smooth(25,95,bend(side+'UpLeg')));
      this.drives.set(prefix+'Knee',smooth(30,110,bend(side+'Leg')));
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
    if (changed || this.drives.size) this.pull();
  }

  private lists: { readonly position: THREE.BufferAttribute; readonly normal: THREE.BufferAttribute } | null = null;

  public constructor(private readonly dna: NpcDna, private readonly mesh: NpcMesh, private readonly geometry: THREE.BufferGeometry) {
    if(mesh.tissue) for(const [key,shift] of correctives(dna,mesh)){
      this.shifts.set(key,shift);
      this.drives.set(key,0);
    }
    if (mesh.level === 'near' && mesh.charts.some(chart => chart.role === 'tied')) this.shifts.set('tied',braidShift(mesh));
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
    return changed;
  }

  private pull(): void {
    const { mesh, geometry } = this;
    if (usesAnatomy(this.dna.appearance?.revision) && mesh.level !== 'near') return;
    if (!this.lists) {
      this.lists = { position: new THREE.BufferAttribute(mesh.position.slice(), 3), normal: new THREE.BufferAttribute(mesh.normal.slice(), 3) };
      for (const [name, list] of Object.entries(this.lists)) geometry.setAttribute(name, list.setUsage(THREE.DynamicDrawUsage));
    }
    for (const mood of this.weights.keys()) if (!this.shifts.has(mood)) this.shifts.set(mood, moodShift(this.dna, mesh, mood));
    const { position, normal } = this.lists;
    let [first, last] = [Infinity, -1];
    const each = (visit: (vertex: number, i: number, shift: FaceShift, share: number) => void): void => this.shifts.forEach((shift, mood) => shift.vertices.forEach((vertex, i) => visit(vertex, i, shift, mood === 'tied' ? this.swing : mood === 'blink' ? (mesh.tissue && mesh.position[vertex*3]!<0 ? this.rightBlink : this.blink) : this.drives.get(mood) ?? this.weights.get(mood as NpcMood) ?? 0)));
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
