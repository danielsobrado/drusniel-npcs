import * as THREE from 'three/webgpu';
import { LOOK_TEXELS, lookTexels } from '../look';
import type { BeingDna } from '../Being';

const ROWS = 1024;

/** Colours and wear of everybody on stage: a row of one small texture each, so that one material draws them all. */
export class LookTable {
  public readonly texture: THREE.DataTexture;
  private readonly data = new Float32Array(LOOK_TEXELS * ROWS * 4);
  private readonly free = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i);

  public constructor() {
    this.texture = new THREE.DataTexture(this.data, LOOK_TEXELS, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Takes a row. Give it back with `release`. */
  public take(dna: BeingDna): number {
    const row = this.free.pop();
    if (row === undefined) throw new Error(`No more than ${ROWS} people can have looks of their own at once.`);
    this.write(row, dna);
    return row;
  }

  public write(row: number, dna: BeingDna): void {
    this.data.set(lookTexels(dna), row * LOOK_TEXELS * 4);
    this.texture.needsUpdate = true;
  }

  public release(row: number): void {
    this.free.push(row);
  }
}
