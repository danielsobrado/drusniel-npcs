import * as THREE from 'three/webgpu';
import { attribute, varying, dFdx, dFdy, dot, cross, abs, max, sign, positionGeometry, float, normalize, uniform, vec3, vec4 } from 'three/tsl';
import type { BeingDna } from '../Being';
import type { NpcMesh } from '../NpcMesh';
import { ZONE } from '../body/MeshDraft';
import { protectedMip } from '../../config/materials.generated.json';
import { padded, packAtlas } from './atlas';
import { missingSamples, recoverSamples } from './coverage';
import { createNpcGeometry } from './geometry';
import { npcLooks } from './material';
import type { Tiles } from './materialTiles';
import { finishPicture, type RawPicture } from './finishPicture';
import { compileFor, onTarget } from './renderState';
import { npcSurface } from './surface';

type Any = any;

export interface BakedLook {
  readonly color: HTMLCanvasElement;
  /** Roughness in green, metal in blue, as glTF wants them. */
  readonly surface: HTMLCanvasElement;
  readonly emissive?: HTMLCanvasElement;
  readonly normal: HTMLCanvasElement;
  /** Two numbers to a vertex: where it is on the pictures. */
  readonly uv: Float32Array;
}

export interface BakeOptions {
  /** Finishes a picture some other way than on this thread, which takes a while with big ones. */
  readonly finish?: ((picture: RawPicture, signal?: AbortSignal) => Promise<Uint8ClampedArray<ArrayBuffer>>) | undefined;
  readonly signal?: AbortSignal | undefined;
  /** Optional tiled pore/weave maps so baked exports match hybrid close-up materials. */
  readonly tiles?: Tiles | undefined;
}

function canvasOf(pixels: Uint8ClampedArray<ArrayBuffer>, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  (canvas.getContext('2d') as CanvasRenderingContext2D).putImageData(new ImageData(pixels, size, size), 0, 0);
  return canvas;
}

/** Paints what the material would show onto pictures: the same nodes, drawn flat instead of on the body. */
export async function bakeTextures(renderer: THREE.WebGPURenderer, dna: BeingDna, mesh: NpcMesh, size: number, { finish = (picture) => Promise.resolve(finishPicture(picture)), signal, tiles }: BakeOptions = {}): Promise<BakedLook> {
  const { scales, corners, gutter } = packAtlas(mesh.charts, size, !!mesh.detail);
  if (gutter < 2 ** protectedMip) console.warn(`NPC atlas protects only ${Math.log2(gutter)} mip levels at ${size}px`);
  const regions = mesh.charts.map(({width,height}, i) => {
    const [x,y] = corners[i]!;
    const left = Math.floor(x)-gutter, top = Math.floor(y)-gutter;
    return [left,top,left+padded(width*scales[i]!,gutter),top+padded(height*scales[i]!,gutter)] as const;
  });

  const flat = new Float32Array((mesh.position.length / 3) * 3);
  const uv = new Float32Array((mesh.position.length / 3) * 2);
  mesh.charts.forEach(({ start, count }, i) => {
    const [x, y] = corners[i]!;
    const scale = scales[i]!;

    for (let v = start; v < start + count; v += 1) {
      const [u, w] = [(x + mesh.uv[v * 2]! * scale) / size, (y + mesh.uv[v * 2 + 1]! * scale) / size];
      uv.set([u, w], v * 2);
      flat.set([u, 1 - w, 0], v * 3);
    }
  });
  const geometry = createNpcGeometry(mesh);
  geometry.setAttribute('npcFlat', new THREE.BufferAttribute(flat, 3));
  const metric = geometry.getAttribute('uv');
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.computeTangents();
  geometry.setAttribute('uv',metric);
  const row = npcLooks().take(dna);
  const live = mesh.tissue ? { rain: float(0), effort: float(0), exposure: float(0.5) } : undefined;
  const surface = npcSurface(npcLooks().texture, uniform(row), tiles, undefined, live);
  const encode = (value: Any): Any => {
    const linear = value.max(0);
    return linear.mul(12.92).min(linear.max(0.0031308).pow(1 / 2.4).mul(1.055).sub(0.055));
  };
  const glow = mesh.charts.some(chart => mesh.traits[chart.start*4] === ZONE.glow);
  // Solve the height gradient in the same tangent frame exported to glTF.
  const tangent = varying(attribute('tangent','vec4')) as Any;
  const n = normalize(varying(attribute('normal','vec3'))) as Any;
  const t = normalize(tangent.xyz.sub(n.mul(dot(tangent.xyz,n)))) as Any;
  const b = (cross(n,t) as Any).mul(tangent.w);
  const position = varying(positionGeometry) as Any;
  const x = dFdx(position) as Any, y = dFdy(position) as Any;
  const xt = dot(x,t) as Any, xb = dot(x,b) as Any, yt = dot(y,t) as Any, yb = dot(y,b) as Any;
  const det = xt.mul(yb).sub(xb.mul(yt));
  const inv = (sign(det) as Any).div(max(abs(det),1e-14));
  const hx = dFdx(surface.height) as Any, hy = dFdy(surface.height) as Any;
  const slope = vec3(xb.mul(hy).sub(yb.mul(hx)).mul(inv),yt.mul(hx).sub(xt.mul(hy)).mul(inv),float(1));
  const passes: readonly Any[] = [
    vec4(encode(surface.color), 1),
    vec4(surface.occlusion, surface.roughness, surface.metalness, 1),
    vec4((normalize(slope) as Any).mul(0.5).add(0.5), 1),
    ...(glow ? [vec4(encode(surface.emissive.div(2.6)), 1)] : [])
  ];
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const target = new THREE.RenderTarget(size, size, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace });
  const canvases: HTMLCanvasElement[] = [];
  let gaps: ReturnType<typeof missingSamples> | undefined;
  try {
    for (const [index, output] of passes.entries()) {
      signal?.throwIfAborted();
      const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false });
      try {
        material.positionNode = attribute('npcFlat', 'vec3');
        material.fragmentNode = output;
        const scene = new THREE.Scene();
        const drawn = new THREE.Mesh(geometry, material);
        drawn.frustumCulled = false;
        scene.add(drawn);
        // The stage goes on drawing while this waits, so the renderer is given back every time.
        await compileFor(renderer, target, scene, camera);
        signal?.throwIfAborted();
        onTarget(renderer, target, () => {
          renderer.clear();
          renderer.render(scene, camera);
        });
        const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size) as unknown as Uint8Array;
        signal?.throwIfAborted();
        gaps ??= missingSamples(raw,size,uv,mesh.index);
        let missed = 0;
        for (const [quarter,ids] of gaps) {
          const zoom = camera.clone();
          zoom.setViewOffset(size*2,size*2,(quarter%2)*size,Math.floor(quarter/2)*size,size,size);
          onTarget(renderer,target,() => {
            renderer.clear();
            renderer.render(scene,zoom);
          });
          const samples = await renderer.readRenderTargetPixelsAsync(target,0,0,size,size) as unknown as Uint8Array;
          signal?.throwIfAborted();
          missed += recoverSamples(raw,samples,size,ids,index);
        }
        if (!index && missed) console.warn(`NPC atlas at ${size}px has ${missed} unresolved subpixel locations before padding`);
        const pixels = await finish({ raw, size, regions, padding:gutter, empty: index === 3 ? [0,0,0] : index === 2 ? [128, 128, 255] : index === 1 ? [255, 160, 0] : [90, 80, 70] }, signal);
        signal?.throwIfAborted();
        canvases.push(canvasOf(pixels,size));
      } finally {
        material.dispose();
      }
    }
  } finally {
    npcLooks().release(row);
    target.dispose();
    geometry.dispose();
  }
  const [color, rough, normal] = canvases as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
  return { color, surface: rough, normal, uv, ...(canvases[3] ? {emissive:canvases[3]} : {}) };
}
