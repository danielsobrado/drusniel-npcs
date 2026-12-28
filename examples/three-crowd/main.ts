import * as THREE from 'three/webgpu';
import { townsfolk } from '@drusniel/procedural-npc/presets';
import { createNpcBuilder, createNpcCrowd } from '@drusniel/procedural-npc/three';

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL:params.has('webgl') });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#aebcc8');
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
camera.position.set(7, 3.4, 9);
camera.lookAt(0, 1, 0);

const sun = new THREE.DirectionalLight('#ffe2b8', 3.4);
sun.position.set(12, 16, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 60 });
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#7d7466', roughness: 1 }));
ground.receiveShadow = true;
scene.add(sun, new THREE.HemisphereLight('#c8d8ea', '#6d6250', 1.6), ground);

const builder = createNpcBuilder({
  workers: 2,
  createWorker: () => new Worker(new URL('@drusniel/procedural-npc/worker', import.meta.url), { type: 'module' })
});

// One of them close by, with fingers, a face and a skeleton of his own.
const revision = params.has('detailed') ? 2 as const : 1 as const;
const [first, ...others] = townsfolk('Example', 'lumeshire', 9).map(recipe => ({ ...recipe, revision }));
const npc = await builder.build(first!);
npc.position.set(4.6, 0, 6);
npc.rotation.y = 0.7;
npc.play({ clip: 'talk' });
scene.add(npc);

// Eight bodies shared by eighty people, two draw calls each.
const looks = await Promise.all(others.map((recipe) => builder.look(recipe)));
const crowd = createNpcCrowd(looks, { copies: 16 });
for (let i = 0; i < 80; i += 1) {
  const person = crowd.join(i % looks.length, 0, (i * 0.618) % 1);
  person.play('walk');
  person.speed = person.motion.pace;
}
scene.add(crowd);

const resize = (): void => {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const seconds = Math.min(0.1, (now - last) / 1000);
  last = now;
  crowd.people.forEach((person, i) => {
    // Rings that turn at each one's own pace.
    const radius = 2.5 + (i % 8) * 1.1;
    const angle = i * 2.4 + (now / 1000) * (person.speed! / radius);
    person.x = Math.sin(angle) * radius;
    person.z = Math.cos(angle) * radius;
    person.yaw = angle + Math.PI / 2;
  });
  npc.update(seconds);
  crowd.update(seconds, camera);
  renderer.render(scene, camera);
});
