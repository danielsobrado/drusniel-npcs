import * as THREE from 'three/webgpu';
import { NPC_MOODS, closureShift, moodShift, type FaceShift, type NpcMood } from '../body/faceField';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';

/** Faces somebody makes: pulls on the vertices of the head, added up where it is drawn from. Nothing is copied until the first one. */
export class FaceLayer {
  /** How far each face is made now, from 0 to 1. */
  public readonly weights = new Map<NpcMood, number>();
  private readonly shifts = new Map<NpcMood | 'blink', FaceShift>();
  private blink = 0;

  public close(value: number): void {
    if (!this.dna.appearance || this.mesh.level !== 'near' || this.blink === value) return;
    if (!this.shifts.has('blink')) this.shifts.set('blink', closureShift(this.dna, this.mesh));
    this.blink = value;
    this.pull();
  }
  private lists: { readonly position: THREE.BufferAttribute; readonly normal: THREE.BufferAttribute } | null = null;

  public constructor(private readonly dna: NpcDna, private readonly mesh: NpcMesh, private readonly geometry: THREE.BufferGeometry) {}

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
    if (changed) this.pull();
    return changed;
  }

  private pull(): void {
    const { mesh, geometry } = this;
    if (!this.lists) {
      this.lists = { position: new THREE.BufferAttribute(mesh.position.slice(), 3), normal: new THREE.BufferAttribute(mesh.normal.slice(), 3) };
      for (const [name, list] of Object.entries(this.lists)) geometry.setAttribute(name, list.setUsage(THREE.DynamicDrawUsage));
    }
    for (const mood of this.weights.keys()) if (!this.shifts.has(mood)) this.shifts.set(mood, moodShift(this.dna, mesh, mood));
    const { position, normal } = this.lists;
    let [first, last] = [Infinity, -1];
    const each = (visit: (vertex: number, i: number, shift: FaceShift, share: number) => void): void => this.shifts.forEach((shift, mood) => shift.vertices.forEach((vertex, i) => visit(vertex, i, shift, mood === 'blink' ? this.blink : this.weights.get(mood) ?? 0)));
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
      for (let k = 0; k < 3; k += 1) {
        position.array[vertex * 3 + k]! += shift.position[i * 3 + k]! * share;
        normal.array[vertex * 3 + k]! += shift.normal[i * 3 + k]! * share;
      }
    });
    if (last < 0) return;
    for (const list of [position, normal]) {
      list.clearUpdateRanges();
      list.addUpdateRange(first * 3, (last - first + 1) * 3);
      list.needsUpdate = true;
    }
  }
}
