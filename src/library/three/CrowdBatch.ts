import * as THREE from 'three/webgpu';
import type { NpcMesh } from '../NpcMesh';
import { createNpcGeometry } from './geometry';

interface Page {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly copies: THREE.InstancedInterleavedBuffer;
}

/** Numbers of one copy: where it stands and which way it faces, and then its moment and its colours, four each. */
const [PLAIN, FRAMES] = [8, 4];
/** And with light of their own: the eight numbers of it after those. */
export const LIT = 8;

/** Copies of one body at one level. It has room for `size` of them, and takes another page, a draw call more, when that is not enough. */
export class CrowdBatch {
  public count = 0;
  private readonly pages: Page[] = [];
  private readonly source: THREE.BufferGeometry;
  private readonly stride: number;

  public constructor(mesh: NpcMesh, private readonly size: number, private readonly material: THREE.Material, private readonly castShadow: boolean, private readonly parent: THREE.Object3D, private readonly lit = false) {
    this.stride = PLAIN + (lit ? LIT : 0);
    this.source = createNpcGeometry(mesh);
    this.addPage();
  }

  public get draws(): number {
    return Math.ceil(this.count / this.size);
  }

  /** Bytes of the lists that say where copies stand and what they do. */
  public get bytes(): number {
    return this.pages.reduce((sum, { copies }) => sum + copies.array.byteLength, 0);
  }

  private addPage(): Page {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(this.source.index);
    for (const [name, list] of Object.entries(this.source.attributes)) geometry.setAttribute(name, list);
    // Both lists in one buffer: with the seven of the body that makes eight, the most that every graphics card takes.
    const copies = new THREE.InstancedInterleavedBuffer(new Float32Array(this.size * this.stride), this.stride);
    copies.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('npcPlace', new THREE.InterleavedBufferAttribute(copies, 4, 0));
    geometry.setAttribute('npcFrames', new THREE.InterleavedBufferAttribute(copies, 4, FRAMES));
    if (this.lit) for (const [i, name] of ['npcLight', 'npcLight2'].entries()) geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(copies, 4, PLAIN + i * 4));
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.parent.add(mesh);
    const page = { mesh, geometry, copies };
    this.pages.push(page);
    return page;
  }

  public begin(): void {
    this.count = 0;
  }

  /** Room for one more: the list to write to, and where in it the place and the frames go. */
  public next(): { readonly list: Float32Array; readonly place: number; readonly frames: number; readonly light: number } {
    const { copies } = this.pages[Math.floor(this.count / this.size)] ?? this.addPage();
    const place = (this.count % this.size) * this.stride;
    this.count += 1;
    return { list: copies.array as Float32Array, place, frames: place + FRAMES, light: place + PLAIN };
  }

  public end(): void {
    this.pages.forEach(({ mesh, geometry, copies }, i) => {
      const count = Math.max(0, Math.min(this.size, this.count - i * this.size));
      mesh.visible = count > 0;
      geometry.instanceCount = count;
      if (count === 0) return;
      copies.clearUpdateRanges();
      copies.addUpdateRange(0, count * this.stride);
      copies.needsUpdate = true;
    });
  }

  public dispose(): void {
    for (const { geometry } of this.pages) geometry.dispose();
    this.source.dispose();
  }
}
