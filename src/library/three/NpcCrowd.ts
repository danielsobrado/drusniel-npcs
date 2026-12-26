import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, int, ivec2, mix, normalGeometry, normalLocal, positionGeometry, sin, textureLoad, varying, vec3, vec4 } from 'three/tsl';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import { BAKED_FRAMES, BAKED_ROWS, BAKED_TEXELS, bakedRow } from '../motion/bakeMotion';
import type { NpcClip } from '../motion/clips';
import { NpcMotion } from '../motion/NpcMotion';
import { LEVEL_BONES } from '../rig/bones';
import { createNpcGeometry } from './geometry';
import { dressMaterial, npcLooks } from './material';

type Any = any;

/** One body and its movements, of which a crowd shows many copies. */
export interface CrowdLook {
  readonly dna: NpcDna;
  readonly middle: NpcMesh;
  readonly far: NpcMesh;
  readonly motion: Float32Array;
}

export interface NpcCrowdOptions {
  /** Most people of one look at a time. */
  readonly copies?: number;
  /** Colours for copies of a look to pick from besides its own: other people of the same town. */
  readonly palettes?: readonly NpcDna[];
  /** Metres from the camera to where bodies get simpler, and to where they are no longer drawn. */
  readonly simpler?: number;
  readonly gone?: number;
  readonly castShadow?: boolean;
}

/** Texture rows on a page: old graphics cards end at 8192. */
const PAGE = 8192;
const FADE = 0.3;

/** Somebody in a crowd. Move them by writing to their fields; `play` changes what they do. */
export class CrowdPerson {
  public x = 0;
  public y = 0;
  public z = 0;
  public yaw = 0;
  /** Metres a second while they walk or run. */
  public speed: number | undefined;
  /** Not drawn by the crowd: somebody with a skeleton of their own stands in. */
  public hidden = false;
  public phase: number;
  private clip: NpcClip = 'idle';
  private left = 0;
  private fade = 1;

  public constructor(public readonly look: number, public readonly palette: number, public readonly motion: NpcMotion, phase: number) {
    this.phase = phase;
  }

  public get doing(): NpcClip {
    return this.clip;
  }

  public play(clip: NpcClip): void {
    if (clip === this.clip) return;
    this.left = this.row();
    this.fade = 0;
    this.clip = clip;
  }

  public advance(seconds: number): void {
    const { clip, motion, speed } = this;
    const rate = clip === 'walk' || clip === 'run' ? motion.stepRate(clip, speed ?? (clip === 'walk' ? motion.pace : motion.runPace)) : 1 / motion.seconds(clip);
    this.phase = (this.phase + seconds * rate) % 1;
    this.fade = Math.min(1, this.fade + seconds / FADE);
  }

  private row(): number {
    return bakedRow(this.clip) + Math.floor(this.phase * BAKED_FRAMES) % BAKED_FRAMES;
  }

  /** Two rows of the motion texture and how far it is from one to the other. */
  public frames(out: Float32Array, at: number, base: number): void {
    const now = this.row();
    if (this.fade < 1) {
      out[at] = base + this.left;
      out[at + 1] = base + now;
      out[at + 2] = this.fade;
      return;
    }
    const frame = this.phase * BAKED_FRAMES;
    out[at] = base + now;
    out[at + 1] = base + bakedRow(this.clip) + (Math.floor(frame) + 1) % BAKED_FRAMES;
    out[at + 2] = frame - Math.floor(frame);
  }
}

interface Batch {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly place: THREE.InstancedBufferAttribute;
  readonly frames: THREE.InstancedBufferAttribute;
  count: number;
}

/** Everybody of a level at bones they share with the level above. */
function sharedBones(mesh: NpcMesh): NpcMesh {
  if (mesh.level === 'middle') return mesh;
  const to = LEVEL_BONES[mesh.level].map((bone) => LEVEL_BONES.middle.indexOf(bone));
  return { ...mesh, skinIndex: mesh.skinIndex.map((bone) => to[bone] as number) };
}

/** Many people at once: two draw calls to a look, whatever their number, moved on the graphics card. */
export class NpcCrowd extends THREE.Group {
  public readonly people: CrowdPerson[] = [];
  private readonly batches: { readonly middle: Batch; readonly far: Batch }[];
  private readonly motions: readonly NpcMotion[];
  private readonly rows: readonly number[];
  private readonly bones: THREE.DataTexture;
  private readonly material: THREE.MeshPhysicalNodeMaterial;
  private readonly simpler: number;
  private readonly gone: number;
  private readonly copies: number;
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.4);
  private readonly eye = new THREE.Vector3();

  public constructor(looks: readonly CrowdLook[], { copies = 128, palettes = [], simpler = 13, gone = 140, castShadow = true }: NpcCrowdOptions = {}) {
    super();
    this.name = 'npc-crowd';
    this.simpler = simpler;
    this.gone = gone;
    this.copies = copies;
    this.motions = looks.map(({ dna }) => new NpcMotion(dna));
    this.rows = [...looks.map(({ dna }) => dna), ...palettes].map((dna) => npcLooks().take(dna));
    this.bones = motionTexture(looks);
    this.material = dressMaterial(new THREE.MeshPhysicalNodeMaterial(), (varying((attribute('npcFrames', 'vec4') as Any).w) as Any).add(0.5));
    this.material.name = 'npc-crowd';
    this.material.positionNode = moved(this.bones);
    this.batches = looks.map((look) => ({ middle: this.batch(look.middle, castShadow), far: this.batch(sharedBones(look.far), castShadow) }));
  }

  private batch(mesh: NpcMesh, castShadow: boolean): Batch {
    const source = createNpcGeometry(mesh);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const [name, list] of Object.entries(source.attributes)) geometry.setAttribute(name, list);
    const [place, frames] = [new THREE.InstancedBufferAttribute(new Float32Array(this.copies * 4), 4), new THREE.InstancedBufferAttribute(new Float32Array(this.copies * 4), 4)];
    place.setUsage(THREE.DynamicDrawUsage);
    frames.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('npcPlace', place);
    geometry.setAttribute('npcFrames', frames);
    geometry.instanceCount = 0;
    const drawn = new THREE.Mesh(geometry, this.material);
    drawn.frustumCulled = false;
    drawn.castShadow = castShadow;
    drawn.receiveShadow = true;
    drawn.visible = false;
    this.add(drawn);
    return { mesh: drawn, geometry, place, frames, count: 0 };
  }

  /** Lets somebody in. `palette` 0 is the look's own, others come from the options. */
  public join(look: number, palette = 0, phase = Math.random()): CrowdPerson {
    const motion = this.motions[look];
    if (!motion) throw new Error(`There is no look ${look} in this crowd.`);
    const row = palette === 0 ? look : this.motions.length + palette - 1;
    if (!(row in this.rows)) throw new Error(`There are no colours ${palette} in this crowd: it has ${this.rows.length - this.motions.length} besides those of its looks.`);
    const person = new CrowdPerson(look, row, motion, phase);
    this.people.push(person);
    return person;
  }

  public leave(person: CrowdPerson): void {
    const at = this.people.indexOf(person);
    if (at >= 0) this.people.splice(at, 1);
  }

  /** Moves everybody on, leaves out who is not seen and gives those far off a simpler body. */
  public update(seconds: number, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const { middle, far } of this.batches) middle.count = far.count = 0;
    for (const person of this.people) {
      person.advance(seconds);
      if (person.hidden) continue;
      this.sphere.center.set(person.x, person.y + 1, person.z);
      const distance = this.eye.distanceTo(this.sphere.center);
      // Shadows of people just out of sight are still seen, so the margin is wide near by.
      this.sphere.radius = distance < 30 ? 5 : 1.4;
      if (distance > this.gone || !this.frustum.intersectsSphere(this.sphere)) continue;
      const batch = this.batches[person.look]![distance < this.simpler ? 'middle' : 'far'];
      if (batch.count >= this.copies) continue;
      const at = batch.count * 4;
      batch.place.array.set([person.x, person.y, person.z, person.yaw], at);
      person.frames(batch.frames.array as Float32Array, at, person.look * BAKED_ROWS);
      batch.frames.array[at + 3] = this.rows[person.palette]!;
      batch.count += 1;
    }
    for (const batch of this.batches.flatMap(({ middle, far }) => [middle, far])) {
      batch.mesh.visible = batch.count > 0;
      batch.geometry.instanceCount = batch.count;
      if (batch.count === 0) continue;
      for (const list of [batch.place, batch.frames]) {
        list.clearUpdateRanges();
        list.addUpdateRange(0, batch.count * 4);
        list.needsUpdate = true;
      }
    }
  }

  /** People drawn in the last frame, near and far. */
  public get drawn(): { readonly middle: number; readonly far: number } {
    return this.batches.reduce((sum, { middle, far }) => ({ middle: sum.middle + middle.count, far: sum.far + far.count }), { middle: 0, far: 0 });
  }

  public dispose(): void {
    for (const { middle, far } of this.batches) {
      middle.geometry.dispose();
      far.geometry.dispose();
    }
    this.material.dispose();
    this.bones.dispose();
    for (const row of this.rows) npcLooks().release(row);
    this.removeFromParent();
  }
}

/** The matrices of all looks: one row a moment, on as many pages side by side as they need. */
function motionTexture(looks: readonly CrowdLook[]): THREE.DataTexture {
  const rows = looks.length * BAKED_ROWS;
  const pages = Math.ceil(rows / PAGE);
  const height = Math.min(rows, PAGE);
  const width = pages * BAKED_TEXELS;
  const data = new Float32Array(width * height * 4);
  looks.forEach(({ motion }, look) => {
    for (let row = 0; row < BAKED_ROWS; row += 1) {
      const at = look * BAKED_ROWS + row;
      data.set(motion.subarray(row * BAKED_TEXELS * 4, (row + 1) * BAKED_TEXELS * 4), ((at % PAGE) * width + Math.floor(at / PAGE) * BAKED_TEXELS) * 4);
    }
  });
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Bends a vertex by its bones at the moment of its copy, and sets it down where the copy stands. */
function moved(bones: THREE.DataTexture): Any {
  return Fn(() => {
    const [skin, share, place, frames] = [attribute('skinIndex', 'vec4'), attribute('skinWeight', 'vec4'), attribute('npcPlace', 'vec4'), attribute('npcFrames', 'vec4')] as Any[];
    const row = (index: Any, bone: Any, line: number): Any => {
      const at = int(index);
      return textureLoad(bones, ivec2(at.div(PAGE).mul(BAKED_TEXELS).add(int(bone).mul(3)).add(line), at.mod(PAGE)));
    };
    const line = (n: number): Any => {
      let sum: Any = vec4(0);
      for (const k of ['x', 'y', 'z', 'w']) sum = sum.add(mix(row(frames.x, skin[k], n), row(frames.y, skin[k], n), frames.z).mul(share[k]));
      return sum.toVar();
    };
    const [a, b, c] = [line(0), line(1), line(2)];
    const [turnCos, turnSin] = [cos(place.w), sin(place.w)];
    const turned = (v: Any): Any => vec3(v.x.mul(turnCos).add(v.z.mul(turnSin)), v.y, v.z.mul(turnCos).sub(v.x.mul(turnSin)));
    const p = vec4(positionGeometry, float(1));
    const n = vec4(normalGeometry, float(0));
    normalLocal.assign(turned(vec3(a.dot(n), b.dot(n), c.dot(n))).normalize());
    return turned(vec3(a.dot(p), b.dot(p), c.dot(p))).add(place.xyz);
  })();
}

export const createNpcCrowd = (looks: readonly CrowdLook[], options?: NpcCrowdOptions): NpcCrowd => new NpcCrowd(looks, options);
