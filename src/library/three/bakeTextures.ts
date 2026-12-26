import * as THREE from 'three/webgpu';
import { attribute, dFdx, dFdy, float, normalize, uniform, vec3, vec4 } from 'three/tsl';
import type { BeingDna } from '../Being';
import type { NpcMesh } from '../NpcMesh';
import { packAtlas } from './atlas';
import { createNpcGeometry } from './geometry';
import { npcLooks } from './material';
import { npcSurface } from './surface';

type Any = any;

export interface BakedLook {
  readonly color: HTMLCanvasElement;
  /** Roughness in green, metal in blue, as glTF wants them. */
  readonly surface: HTMLCanvasElement;
  readonly normal: HTMLCanvasElement;
  /** Two numbers to a vertex: where it is on the pictures. */
  readonly uv: Float32Array;
}

const SPREAD = 4;

/** Carries colours a few pixels over the rim of every chart. */
function spread(pixels: Uint8ClampedArray, size: number): void {
  for (let round = 0; round < SPREAD; round += 1) {
    const before = pixels.slice();
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const at = (y * size + x) * 4;
      if (before[at + 3]! > 0) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [i, j] = [x + dx, y + dy];
        if (i < 0 || j < 0 || i >= size || j >= size) continue;
        const from = (j * size + i) * 4;
        if (before[from + 3]! === 0) continue;
        pixels.set(before.subarray(from, from + 4), at);
        break;
      }
    }
  }
}

function canvasOf(raw: ArrayLike<number>, size: number, empty: readonly [number, number, number]): HTMLCanvasElement {
  const pixels = new Uint8ClampedArray(size * size * 4);
  // Rows read back from the card may be padded to 256 bytes.
  const stride = raw.length / size;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size * 4; x += 1) pixels[y * size * 4 + x] = raw[y * stride + x] ?? 0;
  spread(pixels, size);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) pixels.set(empty, i);
    pixels[i + 3] = 255;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  (canvas.getContext('2d') as CanvasRenderingContext2D).putImageData(new ImageData(pixels, size, size), 0, 0);
  return canvas;
}

/** Paints what the material would show onto pictures: the same nodes, drawn flat instead of on the body. */
export async function bakeTextures(renderer: THREE.WebGPURenderer, dna: BeingDna, mesh: NpcMesh, size: number): Promise<BakedLook> {
  const { scale, corners } = packAtlas(mesh.charts, size);
  const flat = new Float32Array((mesh.position.length / 3) * 3);
  const uv = new Float32Array((mesh.position.length / 3) * 2);
  mesh.charts.forEach(({ start, count }, i) => {
    const [x, y] = corners[i]!;
    for (let v = start; v < start + count; v += 1) {
      const [u, w] = [(x + mesh.uv[v * 2]! * scale) / size, (y + mesh.uv[v * 2 + 1]! * scale) / size];
      uv.set([u, w], v * 2);
      flat.set([u, 1 - w, 0], v * 3);
    }
  });
  const geometry = createNpcGeometry(mesh);
  geometry.setAttribute('npcFlat', new THREE.BufferAttribute(flat, 3));
  const row = npcLooks().take(dna);
  const surface = npcSurface(npcLooks().texture, uniform(row));
  const encode = (value: Any): Any => value.max(0).pow(1 / 2.2);
  const slope = vec3((dFdx(surface.height) as Any).mul(-scale), (dFdy(surface.height) as Any).mul(-scale), float(1));
  const passes: readonly Any[] = [
    vec4(encode(surface.color.add(surface.emissive.mul(0.4))), 1),
    vec4(1, surface.roughness, surface.metalness, 1),
    vec4((normalize(slope) as Any).mul(0.5).add(0.5), 1)
  ];
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const target = new THREE.RenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace });
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color() as Any).clone(), alpha: renderer.getClearAlpha(), tone: renderer.toneMapping };
  const canvases: HTMLCanvasElement[] = [];
  try {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    for (const [index, output] of passes.entries()) {
      const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false });
      material.positionNode = attribute('npcFlat', 'vec3');
      material.fragmentNode = output;
      const scene = new THREE.Scene();
      const drawn = new THREE.Mesh(geometry, material);
      drawn.frustumCulled = false;
      scene.add(drawn);
      renderer.setRenderTarget(target);
      await renderer.compileAsync(scene, camera);
      renderer.clear();
      renderer.render(scene, camera);
      const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size);
      canvases.push(canvasOf(raw as ArrayLike<number>, size, index === 2 ? [128, 128, 255] : [90, 80, 70]));
      material.dispose();
    }
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.color, before.alpha);
    renderer.toneMapping = before.tone;
    npcLooks().release(row);
    target.dispose();
    geometry.dispose();
  }
  const [color, rough, normal] = canvases as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
  return { color, surface: rough, normal, uv };
}
