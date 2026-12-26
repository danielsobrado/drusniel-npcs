import * as THREE from 'three/webgpu';
import { RandomStream, hash128 } from '../random';

const SIZE = 256;
let shared: THREE.DataTexture | null = null;

/** Smooth noise that closes on itself after `cells` cells each way. */
function lattice(across: number, down: number, random: RandomStream): (x: number, y: number) => number {
  const values = Float32Array.from({ length: across * down }, () => random.next());
  const at = (x: number, y: number): number => values[(y % down) * across + (x % across)]!;
  return (u, v) => {
    const [x, y] = [u * across, v * down];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [x - i, y - j].map((t) => t * t * (3 - 2 * t)) as [number, number];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/** Distance to the nearest of scattered points, 0 at a point. */
function cells(count: number, random: RandomStream): (u: number, v: number) => number {
  const points = Float32Array.from({ length: count * count * 2 }, () => random.next());
  return (u, v) => {
    const [x, y] = [u * count, v * count];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let near = 2;
    for (let b = -1; b <= 1; b += 1) for (let a = -1; a <= 1; a += 1) {
      const cell = (((j + b + count) % count) * count + ((i + a + count) % count)) * 2;
      near = Math.min(near, Math.hypot(i + a + points[cell]! - x, j + b + points[cell + 1]! - y));
    }
    return Math.min(1, near);
  };
}

/** The one texture of the library, made in code: clouds, cells, fibres that run along v, and grain. */
export function npcNoise(): THREE.DataTexture {
  if (shared) return shared;
  const random = new RandomStream(hash128('npc-noise'));
  const clouds = [4, 8, 16, 32].map((n) => lattice(n, n, random));
  const spots = cells(24, random);
  const fibres = [[64, 3], [128, 6], [32, 2]].map(([a, b]) => lattice(a!, b!, random));
  const grain = [lattice(64, 64, random), lattice(128, 128, random)];
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) {
    const [u, v] = [x / SIZE, y / SIZE];
    const cloud = clouds.reduce((sum, layer, i) => sum + layer(u, v) * 0.5 ** i, 0) / 1.875;
    const fibre = fibres[0]!(u, v) * 0.45 + fibres[1]!(u, v) * 0.35 + fibres[2]!(u, v) * 0.2;
    data.set([cloud, spots(u, v), fibre, grain[0]!(u, v) * 0.5 + grain[1]!(u, v) * 0.5].map((value) => Math.round(value * 255)), (y * SIZE + x) * 4);
  }
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.magFilter = THREE.LinearFilter;
  shared.generateMipmaps = true;
  shared.anisotropy = 4;
  shared.needsUpdate = true;
  return shared;
}
