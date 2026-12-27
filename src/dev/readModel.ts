import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { App } from '../app/App';
import { compileFor } from '../library/three/renderState';

export interface ReadModel {
  /** Two views of the file as another program sees it, walking and with an expression. JPEG in base64. */
  readonly image: string;
  readonly clips: readonly string[];
  readonly expressions: readonly string[];
  readonly triangles: number;
}

const [WIDE, TALL] = [420, 560];

/** Opens a GLB with the ordinary loader of Three.js, knowing nothing of how it was made, and pictures it. */
export async function readModel({ tools: { stage: { renderer } } }: App, glb: string): Promise<ReadModel> {
  const bytes = Uint8Array.from(atob(glb), (letter) => letter.charCodeAt(0));
  const { scene: model, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, '');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#8b9298');
  const sun = new THREE.DirectionalLight('#fff4e4', 3);
  sun.position.set(2, 3, 3);
  scene.add(model, sun, new THREE.HemisphereLight('#dfe8f2', '#6b6358', 1.6));
  const mixer = new THREE.AnimationMixer(model);
  const walk = animations.find(({ name }) => name === 'walk');
  if (walk) mixer.clipAction(walk).play();
  mixer.update((walk?.duration ?? 0) * 0.1);
  let triangles = 0;
  let expressions: string[] = [];
  model.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    triangles += (mesh.geometry.index?.count ?? 0) / 3;
    expressions = Object.keys(mesh.morphTargetDictionary ?? {});
    const smile = mesh.morphTargetDictionary?.smile;
    if (smile !== undefined && mesh.morphTargetInfluences) mesh.morphTargetInfluences[smile] = 1;
  });
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const [size, middle] = [box.getSize(new THREE.Vector3()), box.getCenter(new THREE.Vector3())];
  const camera = new THREE.PerspectiveCamera(28, WIDE / TALL, 0.05, 100);
  const target = new THREE.RenderTarget(WIDE, TALL, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const canvas = new OffscreenCanvas(WIDE * 2, TALL);
  const pen = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
  const before = renderer.getRenderTarget();
  const whole = Math.max(size.y, (Math.max(size.x, size.z) * TALL) / WIDE);
  const views = [{ at: middle, tall: whole * 1.12 }, { at: new THREE.Vector3(middle.x, box.max.y - size.y * 0.13, box.max.z * 0.5), tall: size.y * 0.3 }];
  try {
    for (const [i, { at, tall }] of views.entries()) {
      const far = tall / 2 / Math.tan(THREE.MathUtils.degToRad(14)) + size.z * 0.3;
      camera.position.set(at.x + Math.sin(0.5) * far, at.y + far * 0.06, at.z + Math.cos(0.5) * far);
      camera.lookAt(at);
      await compileFor(renderer, target, scene, camera);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, WIDE, TALL) as Uint8Array;
      const stride = raw.length / TALL;
      const pixels = new Uint8ClampedArray(WIDE * TALL * 4);
      for (let y = 0; y < TALL; y += 1) pixels.set(raw.subarray(y * stride, y * stride + WIDE * 4), y * WIDE * 4);
      pen.putImageData(new ImageData(pixels, WIDE, TALL), i * WIDE, 0);
    }
  } finally {
    renderer.setRenderTarget(before);
    target.dispose();
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  let text = '';
  for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
  return { image: btoa(text), clips: animations.map(({ name }) => name), expressions, triangles };
}
