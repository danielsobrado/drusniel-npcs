import * as THREE from 'three/webgpu';
import type { AnatomyId } from '../library/face/Anatomy';
import { buildBust, type BustPart } from '../library/face/Bust';
import { anatomyOf, type HeadTraits } from '../library/face/vary';

const VIEWS = { front: [0, 0], threeQuarter: [35, 2], side: [90, 0], under: [25, -28] } as const;
export type ClayView = keyof typeof VIEWS;

export interface ClayShot {
  readonly races: readonly AnatomyId[];
  /** People in place of the middle of each race, one after another. */
  readonly people?: readonly (Partial<HeadTraits> & { readonly race: AnatomyId; readonly label?: string })[];
  readonly columns?: number;
  readonly views: readonly ClayView[];
  /** Without ears and tusks. */
  readonly plain?: boolean;
  readonly wire?: boolean;
  /** Only the eyes, nose and mouth. */
  readonly close?: boolean;
  readonly size?: number;
}

const SHADES: Readonly<Record<BustPart, number>> = { skin: 0xa8a39d, ear: 0xa8a39d, eye: 0xc9c7c3, iris: 0x4a4846, pupil: 0x141414, tusk: 0xc4beb2, lining: 0x4a423d };

/** Heads in grey clay, every one from the same places in the same light. Returns a picture and how long each took to build. */
export async function clay({ races, people = races.map((race) => ({ race })), views, columns = views.length, plain = false, wire = false, close = false, size = 420 }: ClayShot): Promise<{ image: string; notes: string[] }> {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setSize(size, size);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  await renderer.init();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a3d41);
  scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x4a443e, 1.5));
  const lights = [[-0.9, 1.4, 3, 2.5], [2.6, 0.6, 1.2, 0.7], [1.2, 1.6, -2.6, 0.9]].map(([x, y, z, power], i) => {
    const light = new THREE.DirectionalLight(0xffffff, power);
    light.position.set(x!, y!, z!);
    if (i === 0) {
      light.castShadow = true;
      light.shadow.mapSize.set(2048, 2048);
      Object.assign(light.shadow.camera, { left: -0.8, right: 0.8, top: 0.8, bottom: -0.9, near: 0.5, far: 6 });
      light.shadow.normalBias = 0.006;
      light.shadow.radius = 2;
      light.shadow.intensity = 0.5;
    }
    return light;
  });
  // The light stays with the camera, so that a profile is lit like a front.
  const rig = new THREE.Group();
  rig.add(...lights, ...lights.map(({ target }) => target));
  scene.add(rig);
  const camera = new THREE.PerspectiveCamera(close ? 9 : 19, 1, 0.1, 20);
  const canvas = document.createElement('canvas');
  const label = 22;
  canvas.width = size * columns;
  canvas.height = (size + label) * Math.ceil((people.length * views.length) / columns);
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  pen.fillStyle = '#1c1e21';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.font = '14px system-ui, sans-serif';
  const notes: string[] = [];
  for (const [index, { race, label: name = race, ...traits }] of people.entries()) {
    const start = performance.now();
    const { parts } = buildBust(anatomyOf(race, traits), plain);
    const took = performance.now() - start;
    notes.push(`${name}: ${parts.reduce((sum, { net }) => sum + net.triangles.length / 3, 0)} triangles, ${Math.round(took)} ms`);
    const head = new THREE.Group();
    for (const { part, net } of parts) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(net.points.flat(), 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(net.normals().flat(), 3));
      geometry.setIndex(net.triangles);
      const glossy = part === 'eye' || part === 'iris' || part === 'pupil';
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardNodeMaterial({ color: SHADES[part], roughness: glossy ? 0.25 : 0.62, wireframe: wire && !glossy }));
      mesh.castShadow = mesh.receiveShadow = true;
      head.add(mesh);
    }
    scene.add(head);
    for (const [column, view] of views.entries()) {
      const tile = index * views.length + column;
      const x = (tile % columns) * size;
      const [turn, lift] = VIEWS[view].map((degrees) => (degrees * Math.PI) / 180) as [number, number];
      const far = 4.2;
      const aim = close ? new THREE.Vector3(0, -0.15, 0.2) : new THREE.Vector3(0, -0.09, 0.02);
      camera.position.set(Math.sin(turn) * Math.cos(lift) * far, Math.sin(lift) * far, Math.cos(turn) * Math.cos(lift) * far).add(aim);
      camera.lookAt(aim);
      rig.rotation.y = turn;
      // Shadows are drawn once a frame: without a new one, a head would wear those of the head before.
      await new Promise(requestAnimationFrame);
      await renderer.renderAsync(scene, camera);
      const y = Math.floor(tile / columns) * (size + label);
      pen.drawImage(renderer.domElement, x, y + label, size, size);
      pen.fillStyle = '#e8eaed';
      pen.fillText(views.length > 1 ? `${name} · ${view}` : name, x + 8, y + 16);
    }
    head.traverse((child) => { if (child instanceof THREE.Mesh) { child.geometry.dispose(); (child.material as THREE.Material).dispose(); } });
    scene.remove(head);
  }
  renderer.dispose();
  return { image: canvas.toDataURL('image/jpeg', 0.92).split(',')[1] as string, notes };
}
