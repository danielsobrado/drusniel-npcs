import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, normalLocal, sin, varying, vec3 } from 'three/tsl';
import { moverOf, skeletonOf, type BeingClip, type BeingDna } from '../Being';
import type { NpcMesh } from '../NpcMesh';
import { BAKED_FRAMES, BAKED_ROWS, bakedRow, bakedTexels } from '../motion/bakeMotion';
import { rateOf, type Mover } from '../motion/Mover';
import type { Rig } from '../rig/Rig';
import { CrowdPictures } from './CrowdPictures';
import { PAGE, bentByBones } from './crowdBones';
import { createNpcGeometry } from './geometry';
import { dressMaterial, npcLooks } from './material';

type Any = any;

/** One body and its movements, of which a crowd shows many copies. */
export interface CrowdLook {
  readonly dna: BeingDna;
  readonly middle: NpcMesh;
  readonly far: NpcMesh;
  readonly motion: Float32Array;
}

export interface NpcCrowdOptions {
  /** Most people of one look at a time. */
  readonly copies?: number;
  /** Colours for copies of a look to pick from besides its own: other people of the same town. */
  readonly palettes?: readonly BeingDna[];
  /** Metres from the camera to where bodies get simpler, and to where they are no longer drawn. */
  readonly simpler?: number;
  readonly gone?: number;
  /** Metres from the camera to where people become pictures, once `paint` has taken them. Pictures throw no shadow. */
  readonly flat?: number;
  readonly castShadow?: boolean;
}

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
  private clip: BeingClip = 'idle';
  private left = 0;
  private fade = 1;

  public constructor(public readonly look: number, public readonly palette: number, public readonly motion: Mover, phase: number) {
    this.phase = phase;
  }

  public get doing(): BeingClip {
    return this.clip;
  }

  public play(clip: BeingClip): void {
    if (clip === this.clip) return;
    this.left = this.row();
    this.fade = 0;
    this.clip = clip;
  }

  public advance(seconds: number): void {
    this.phase = (this.phase + seconds * rateOf(this.motion, this.clip, this.speed)) % 1;
    this.fade = Math.min(1, this.fade + seconds / FADE);
  }

  private row(): number {
    return bakedRow(this.motion, this.clip) + Math.floor(this.phase * BAKED_FRAMES) % BAKED_FRAMES;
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
    out[at + 1] = base + bakedRow(this.motion, this.clip) + (Math.floor(frame) + 1) % BAKED_FRAMES;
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
function sharedBones(mesh: NpcMesh, { levels }: Rig): NpcMesh {
  if (mesh.level === 'middle') return mesh;
  const to = levels[mesh.level].map((bone) => levels.middle.indexOf(bone));
  return { ...mesh, skinIndex: mesh.skinIndex.map((bone) => to[bone] as number) };
}

/** Many people at once: two draw calls to a look, whatever their number, moved on the graphics card. */
export class NpcCrowd extends THREE.Group {
  public readonly people: CrowdPerson[] = [];
  private readonly batches: { readonly middle: Batch; readonly far: Batch }[];
  private readonly motions: readonly Mover[];
  private readonly rows: readonly number[];
  private readonly bones: THREE.DataTexture;
  private readonly material: THREE.MeshPhysicalNodeMaterial;
  private readonly simpler: number;
  private readonly gone: number;
  /** Metres to where people become pictures. */
  public flat: number;
  private readonly pictures: CrowdPictures;
  private readonly copies: number;
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.4);
  private readonly eye = new THREE.Vector3();

  public constructor(looks: readonly CrowdLook[], { copies = 128, palettes = [], simpler = 13, flat = 45, gone = 140, castShadow = true }: NpcCrowdOptions = {}) {
    super();
    this.name = 'npc-crowd';
    this.simpler = simpler;
    this.gone = gone;
    this.flat = flat;
    this.copies = copies;
    this.motions = looks.map(({ dna }) => moverOf(dna));
    this.rows = [...looks.map(({ dna }) => dna), ...palettes].map((dna) => npcLooks().take(dna));
    const rigs = looks.map(({ dna }) => skeletonOf(dna).rig);
    const texels = Math.max(...rigs.map(bakedTexels));
    this.bones = motionTexture(looks, rigs, texels);
    this.material = dressMaterial(new THREE.MeshPhysicalNodeMaterial(), (varying((attribute('npcFrames', 'vec4') as Any).w) as Any).add(0.5));
    this.material.name = 'npc-crowd';
    this.material.positionNode = moved(this.bones, texels);
    this.batches = looks.map((look, i) => ({ middle: this.batch(look.middle, castShadow), far: this.batch(sharedBones(look.far, rigs[i]!), castShadow) }));
    const sitters = looks.map(({ far, motion }, i) => ({ mesh: sharedBones(far, rigs[i]!), motion, stride: bakedTexels(rigs[i]!) * 4, mover: this.motions[i]! }));
    this.pictures = new CrowdPictures(sitters, this.bones, texels, BAKED_ROWS, looks.length * copies);
    this.add(this.pictures.mesh);
  }

  /**
   * Photographs every look, for those farther off than `flat`. Call it once, when the crowd is made: it takes one
   * pass, and until it is done everybody keeps a body.
   */
  public paint(renderer: THREE.WebGPURenderer): Promise<void> {
    return this.pictures.paint(renderer);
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
    this.pictures.begin();
    for (const person of this.people) {
      person.advance(seconds);
      if (person.hidden) continue;
      this.sphere.center.set(person.x, person.y + 1, person.z);
      const distance = this.eye.distanceTo(this.sphere.center);
      // Shadows of people just out of sight are still seen, so the margin is wide near by.
      this.sphere.radius = distance < 30 ? 5 : 1.4;
      if (distance > this.gone || !this.frustum.intersectsSphere(this.sphere)) continue;
      const palette = this.rows[person.palette]!;
      if (distance > this.flat && this.pictures.add({ look: person.look, palette, clip: person.doing, phase: person.phase, x: person.x, y: person.y, z: person.z, yaw: person.yaw }, this.eye)) continue;
      const batch = this.batches[person.look]![distance < this.simpler ? 'middle' : 'far'];
      if (batch.count >= this.copies) continue;
      const at = batch.count * 4;
      batch.place.array.set([person.x, person.y, person.z, person.yaw], at);
      person.frames(batch.frames.array as Float32Array, at, person.look * BAKED_ROWS);
      batch.frames.array[at + 3] = palette;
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
    this.pictures.end();
  }

  /** People drawn in the last frame: near, far and as pictures. */
  public get drawn(): { readonly middle: number; readonly far: number; readonly flat: number } {
    return this.batches.reduce((sum, { middle, far }) => ({ ...sum, middle: sum.middle + middle.count, far: sum.far + far.count }), { middle: 0, far: 0, flat: this.pictures.count });
  }

  public dispose(): void {
    for (const { middle, far } of this.batches) {
      middle.geometry.dispose();
      far.geometry.dispose();
    }
    this.pictures.dispose();
    this.material.dispose();
    this.bones.dispose();
    for (const row of this.rows) npcLooks().release(row);
    this.removeFromParent();
  }
}

/** The matrices of all looks: one row a moment, on as many pages side by side as they need. */
function motionTexture(looks: readonly CrowdLook[], rigs: readonly Rig[], texels: number): THREE.DataTexture {
  const rows = looks.length * BAKED_ROWS;
  const pages = Math.ceil(rows / PAGE);
  const height = Math.min(rows, PAGE);
  const width = pages * texels;
  const data = new Float32Array(width * height * 4);
  looks.forEach(({ motion }, look) => {
    const own = bakedTexels(rigs[look]!) * 4;
    for (let row = 0; row < BAKED_ROWS; row += 1) {
      const at = look * BAKED_ROWS + row;
      data.set(motion.subarray(row * own, (row + 1) * own), ((at % PAGE) * width + Math.floor(at / PAGE) * texels) * 4);
    }
  });
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Bends a vertex by its bones at the moment of its copy, and sets it down where the copy stands. */
function moved(bones: THREE.DataTexture, texels: number): Any {
  return Fn(() => {
    const [place, frames] = [attribute('npcPlace', 'vec4'), attribute('npcFrames', 'vec4')] as Any[];
    const { p, n } = bentByBones(bones, texels, frames.x, frames.y, frames.z);
    const [turnCos, turnSin] = [cos(place.w), sin(place.w)];
    const turned = (v: Any): Any => vec3(v.x.mul(turnCos).add(v.z.mul(turnSin)), v.y, v.z.mul(turnCos).sub(v.x.mul(turnSin)));
    normalLocal.assign(turned(n).normalize());
    return turned(p).add(place.xyz);
  })();
}

export const createNpcCrowd = (looks: readonly CrowdLook[], options?: NpcCrowdOptions): NpcCrowd => new NpcCrowd(looks, options);
