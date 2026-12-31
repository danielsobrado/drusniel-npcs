import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import { expect, it } from 'vitest';
import { bakeMotion, buildNpcMesh, normalizeNpcRecipe, resolveNpc, type NpcRecipeInput } from '../src/library/index';
import { createNpcCrowd } from '../src/library/three/index';

type Any = any;

/** What every WebGPU device offers (`maxVertexBuffers`). A pipeline that asks for more fails, and its mesh is not drawn. */
const MOST = 8;

function deviceless(): Any {
  const renderer = new THREE.WebGPURenderer({ canvas: { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {} } as Any }) as Any;
  renderer.hasFeature = () => false;
  renderer.hasCompatibility = () => true;
  renderer.backend.hasFeature = () => false;
  renderer.backend.capabilities ??= {};
  renderer.backend.capabilities.getUniformBufferLimit = () => 65536;
  renderer._bindings = { getSharedBindGroup: (group: Any) => group };
  return renderer;
}

/** The buffers that three.js would give a pipeline, by its own rules, from the shader it writes. No graphics card is needed. */
function vertexBuffers(mesh: THREE.Mesh, material: THREE.Material, renderer = deviceless()): Any[] {
  const builder = renderer.backend.createNodeBuilder(mesh, renderer);
  Object.assign(builder, { material, camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(), lightsNode: lights([new THREE.DirectionalLight()]) });
  builder.build();
  // As RenderObject.getAttributes does: what the shader reads and the geometry has.
  const read = builder.getAttributesArray().map((one: Any) => mesh.geometry.getAttribute(one.name)).filter(Boolean);
  // The device's own names, which Node lacks.
  const names = globalThis as Any;
  names.GPUInputStepMode ??= { Vertex: 'vertex', Instance: 'instance' };
  return renderer.backend.attributeUtils.getVertexBufferLayout({ getAttributes: () => read });
}

/** What a light draws of a mesh: the renderer puts the nodes of its material on one of its own. */
function shadowOf({ material }: THREE.Mesh, renderer: Any): THREE.Material {
  const shadow = new THREE.NodeMaterial() as Any;
  const { colorNode, depthNode, positionNode } = renderer._getShadowNodes(material);
  return Object.assign(shadow, { isShadowPassMaterial: true, blending: THREE.NoBlending, fog: false, colorNode, depthNode, positionNode });
}

const lookOf = (recipe: NpcRecipeInput): Any => {
  const dna = resolveNpc(normalizeNpcRecipe(recipe));
  return { dna, middle: buildNpcMesh(dna, 'middle'), far: buildNpcMesh(dna, 'far'), motion: bakeMotion(dna) };
};

it.each([[1, 'human'], [2, 'human'], [3, 'orc'], [4, 'orc']] as const)('a crowd of revision %i and its shadows keep within the vertex buffers of any graphics card', (revision, race) => {
  for (const materialMode of ['procedural', 'reduced'] as const) {
    const crowd = createNpcCrowd([lookOf({ npcId: 'buffers', race, revision })], { copies: 2, materialMode });
    const bodies = crowd.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
    expect(bodies).toHaveLength(3);
    for (const mesh of bodies) {
      const renderer = deviceless(), body = vertexBuffers(mesh, mesh.material as THREE.Material, renderer), shadow = vertexBuffers(mesh, shadowOf(mesh, renderer), renderer);
      expect(body.length, `${materialMode}: ${mesh.name || (mesh.material as THREE.Material).name}`).toBeLessThanOrEqual(MOST);
      expect(shadow.length, `${materialMode}: the shadow`).toBeLessThanOrEqual(MOST);
      // What differs from one person to the next moves on by person, and everything else by corner.
      for (const pass of [body, shadow]) expect(pass.filter(({ stepMode }) => stepMode === 'instance').length).toBeGreaterThan(0);
    }
    crowd.dispose();
  }
});

it('a crowd with light of its own takes no more of them', () => {
  const crowd = createNpcCrowd([lookOf({ npcId: 'lit', revision: 2 })], { copies: 2, castShadow: false, lighting: ({ color, normal, light: [a, b] }) => ({ color: color.mul(a.xyz.add(normal.y.mul(b.x))), mask: b.w.greaterThan(0.5) }) });
  for (const mesh of crowd.children.slice(0, 2) as THREE.Mesh[]) {
    const body = vertexBuffers(mesh, mesh.material as THREE.Material);
    expect(body.length).toBeLessThanOrEqual(MOST);
    expect(body.flatMap(({ attributes }: Any) => attributes).length).toBeGreaterThan(MOST);
  }
  crowd.dispose();
});

it('says of every copy where it stands and what it does, and hands over no more than is drawn', () => {
  const crowd = createNpcCrowd([lookOf({ npcId: 'copies', revision: 2 })], { copies: 2 });
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  camera.position.set(0, 1.5, 0);
  camera.updateMatrixWorld();
  // One more than a page holds.
  const people = [-4, -5, -6].map((z, i) => Object.assign(crowd.join(0, 0, i / 4), { x: i / 2, z, yaw: i }));
  crowd.update(0, camera);
  const pages = crowd.children.filter((child): child is THREE.Mesh<THREE.InstancedBufferGeometry> => child instanceof THREE.Mesh && child.visible);
  expect(pages.map(({ geometry }) => geometry.instanceCount)).toEqual([2, 1]);
  people.forEach((person, i) => {
    const { geometry } = pages[Math.floor(i / 2)]!, [place, frames] = [geometry.getAttribute('npcPlace'), geometry.getAttribute('npcFrames')] as THREE.InterleavedBufferAttribute[];
    const wanted = new Float32Array(4);
    person.frames(wanted, 0, 0);
    expect([place!.getX(i % 2), place!.getY(i % 2), place!.getZ(i % 2), place!.getW(i % 2)]).toEqual([person.x, person.y, person.z, person.yaw]);
    expect([frames!.getX(i % 2), frames!.getY(i % 2), frames!.getZ(i % 2)]).toEqual([...wanted.subarray(0, 3)]);
    expect(place!.data).toBe(frames!.data);
  });
  expect(pages.map(({ geometry }) => (geometry.getAttribute('npcPlace') as THREE.InterleavedBufferAttribute).data.updateRanges)).toEqual([[{ start: 0, count: 16 }], [{ start: 0, count: 8 }]]);
  crowd.dispose();
});
