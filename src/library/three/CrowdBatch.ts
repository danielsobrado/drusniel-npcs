import * as THREE from 'three/webgpu';
import type { NpcMesh } from '../NpcMesh';
import { createNpcGeometry } from './geometry';

interface Page {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly place: THREE.InstancedBufferAttribute;
  readonly frames: THREE.InstancedBufferAttribute;
}

/** Copies of one body at one level. It has room for `size` of them, and takes another page, a draw call more, when that is not enough. */
export class CrowdBatch {
  public count = 0;
  private readonly pages: Page[] = [];
  private readonly source: THREE.BufferGeometry;

  public constructor(mesh: NpcMesh, private readonly size: number, private readonly material: THREE.Material, private readonly castShadow: boolean, private readonly parent: THREE.Object3D) {
    this.source = createNpcGeometry(mesh);
    this.addPage();
  }

  public get draws(): number {
    return Math.ceil(this.count / this.size);
  }

  /** Bytes of the lists that say where copies stand and what they do. */
  public get bytes(): number {
    return this.pages.reduce((sum, { place, frames }) => sum + place.array.byteLength + frames.array.byteLength, 0);
  }

  private addPage(): Page {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(this.source.index);
    for (const [name, list] of Object.entries(this.source.attributes)) geometry.setAttribute(name, list);
    const list = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(this.size * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const [place, frames] = [list(), list()];
    geometry.setAttribute('npcPlace', place);
    geometry.setAttribute('npcFrames', frames);
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.parent.add(mesh);
    const page = { mesh, geometry, place, frames };
    this.pages.push(page);
    return page;
  }

  public begin(): void {
    this.count = 0;
  }

  /** Room for one more: the lists to write to, and where. */
  public next(): { readonly place: Float32Array; readonly frames: Float32Array; readonly at: number } {
    const { place, frames } = this.pages[Math.floor(this.count / this.size)] ?? this.addPage();
    const at = (this.count % this.size) * 4;
    this.count += 1;
    return { place: place.array as Float32Array, frames: frames.array as Float32Array, at };
  }

  public end(): void {
    this.pages.forEach(({ mesh, geometry, place, frames }, i) => {
      const count = Math.max(0, Math.min(this.size, this.count - i * this.size));
      mesh.visible = count > 0;
      geometry.instanceCount = count;
      if (count === 0) return;
      for (const list of [place, frames]) {
        list.clearUpdateRanges();
        list.addUpdateRange(0, count * 4);
        list.needsUpdate = true;
      }
    });
  }

  public dispose(): void {
    for (const { geometry } of this.pages) geometry.dispose();
    this.source.dispose();
  }
}
