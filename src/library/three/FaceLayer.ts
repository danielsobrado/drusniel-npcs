import * as THREE from 'three/webgpu';
import { NPC_MOODS, moodShift, type FaceShift, type NpcMood } from '../body/faceField';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';

/** Faces somebody makes: pulls on the vertices of the head, added up where it is drawn from. Nothing is copied until the first one. */
export class FaceLayer {
  /** How far each face is made now, from 0 to 1. */
  public readonly weights = new Map<NpcMood, number>();
  private readonly shifts = new Map<NpcMood, FaceShift>();
  private lists: { readonly position: THREE.BufferAttribute; readonly normal: THREE.BufferAttribute } | null = null;

  public constructor(private readonly dna: NpcDna, private readonly mesh: NpcMesh, private readonly geometry: THREE.BufferGeometry) {}

  /** Goes toward a face by up to `step`. Returns whether anything changed. */
  public toward(mood: NpcMood, strength: number, step: number): boolean {
    let changed = false;
    for (const name of NPC_MOODS) {
      const now = this.weights.get(name) ?? 0;
      const wanted = name === mood && name !== 'calm' ? strength : 0;
      if (now === wanted) continue;
      const next = now < wanted ? Math.min(wanted, now + step) : Math.max(wanted, now - step);
      if (next === 0) this.weights.delete(name);
      else this.weights.set(name, next);
      changed = true;
    }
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
    const each = (visit: (vertex: number, i: number, shift: FaceShift, share: number) => void): void => this.shifts.forEach((shift, mood) => shift.vertices.forEach((vertex, i) => visit(vertex, i, shift, this.weights.get(mood) ?? 0)));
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
