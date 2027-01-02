import { usesAnatomy } from '../NpcRecipe';
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraViewMatrix, cos, normalLocal, sin, varying, vec3 } from 'three/tsl';
import { QUALITY } from '../../config/qualityConfig';
import { moverOf, skeletonOf, type BeingDna } from '../Being';
import type { NpcMesh } from '../NpcMesh';
import { BAKED_FRAMES, bakedRows, bakedTexels } from '../motion/bakeMotion';
import { motionBounds } from '../motion/motionBounds';
import type { Mover } from '../motion/Mover';
import type { Rig } from '../rig/Rig';
import { CrowdBatch, LIT } from './CrowdBatch';
import { CrowdPerson, type CrowdTier } from './CrowdPerson';
import { CrowdPictures } from './CrowdPictures';
import { PAGE, bentByBones } from './crowdBones';
import { SkinMaterial } from './SkinMaterial';
import { dressMaterial, npcLooks, previewMaterial, type MaterialOptions } from './material';
import { bumped, npcSurface } from './surface';

type Any = any;

/** One body and its movements, of which a crowd shows many copies. */
export interface CrowdLook {
  readonly dna: BeingDna;
  readonly middle: NpcMesh;
  readonly far: NpcMesh;
  readonly motion: Float32Array;
}

/** What a crowd in a place without lamps of the scene is told of one point of somebody. */
export interface CrowdSurface {
  readonly color: Any;
  readonly emissive: Any;
  /** Which way it faces in the world. */
  readonly normal: Any;
  /** `CrowdPerson.light`, four numbers each. */
  readonly light: readonly [Any, Any];
}

export interface NpcCrowdOptions extends MaterialOptions {
  /**
   * Lights everybody by hand, from numbers of their own, where no lamp of the scene reaches them. `mask` says which points are
   * drawn at all. Such a crowd has no pictures.
   */
  readonly lighting?: (surface: CrowdSurface) => { readonly color: Any; readonly mask?: Any };
  /** People of one look there is room for at first. More take another draw call for every so many. */
  readonly copies?: number;
  /** Most people the crowd lets in. As many as come, unless told. */
  readonly limit?: number;
  /** Colours for copies of a look to pick from besides its own: other people of the same town. */
  readonly palettes?: readonly BeingDna[];
  /** Metres from the camera to where bodies get simpler, and to where they are no longer drawn. */
  readonly simpler?: number;
  readonly gone?: number;
  /** Metres from the camera to where people become pictures, once `paint` has taken them. Pictures throw no shadow. */
  readonly flat?: number;
  /** Share of a distance somebody has to go past it, or back, before they are drawn in another way. */
  readonly band?: number;
  readonly castShadow?: boolean;
}

const { crowd: LIMITS } = QUALITY;

export interface CrowdCount {
  /** Bodies near and far, and pictures. */
  readonly middle: number;
  readonly far: number;
  readonly flat: number;
  /** Left to somebody else to draw, out of sight, and farther than `gone`. */
  readonly hidden: number;
  readonly culled: number;
  readonly gone: number;
  /** Draw calls of all that, without shadows, and bytes of the lists of copies. */
  readonly draws: number;
  readonly bytes: number;
}

/** The ball a body stays in, whatever it does: its middle in the body's own space, and its radius. */
interface Ball {
  readonly middle: THREE.Vector3;
  readonly radius: number;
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
  private readonly batches: readonly { readonly middle: CrowdBatch; readonly far: CrowdBatch }[];
  private readonly balls: readonly Ball[];
  private readonly limit: number;
  private readonly band: number;
  private readonly shadowRoom: number;
  private left = { hidden: 0, culled: 0, gone: 0 };
  private readonly offsets: readonly number[];
  private readonly motions: readonly Mover[];
  private readonly rows: readonly number[];
  private readonly bones: THREE.DataTexture;
  private readonly previews = new Map<NpcMesh['level'],THREE.MeshPhysicalNodeMaterial>();
  private readonly material: THREE.NodeMaterial;
  private readonly lit: boolean;
  private readonly simpler: number;
  private readonly gone: number;
  /** Metres to where people become pictures. */
  public flat: number;
  private readonly pictures: CrowdPictures;
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();
  private readonly eye = new THREE.Vector3();
  private readonly toClip = new THREE.Matrix4();
  private readonly toHere = new THREE.Matrix4();

  public constructor(looks: readonly CrowdLook[], { copies = LIMITS.copies, limit = Infinity, palettes = [], simpler = LIMITS.simpler, flat = LIMITS.flat, gone = LIMITS.gone, band = LIMITS.band, castShadow = true, lighting, ...options }: NpcCrowdOptions = {}) {
    super();
    this.name = 'npc-crowd';
    this.simpler = simpler;
    this.gone = gone;
    this.lit = !!lighting;
    this.flat = lighting ? Infinity : flat;
    this.limit = limit;
    this.band = band;
    this.shadowRoom = castShadow ? LIMITS.shadowRoom : 0;
    this.motions = looks.map(({ dna }) => moverOf(dna));
    const rigs = looks.map(({ dna }) => skeletonOf(dna).rig);
    let rows = 0;
    this.offsets = this.motions.map((motion,i) => {
      const start = rows;
      const count = bakedRows(motion);
      const stride = bakedTexels(rigs[i]!)*4;
      if (looks[i]!.motion.length !== count*stride) throw new Error('Stale crowd motion. Rebuild the NPC look before adding it.');
      rows += count;
      return start;
    });
    this.rows = npcLooks().takeMany([...looks.map(({ dna }) => dna), ...palettes]);
    const texels = Math.max(...rigs.map(bakedTexels));
    this.bones = motionTexture(looks, rigs, texels, this.offsets, rows);
    const row = (varying((attribute('npcFrames', 'vec4') as Any).w) as Any).add(0.5);
    this.material = lighting ? litMaterial(row, lighting) : dressMaterial(new SkinMaterial(), row);
    this.material.name = 'npc-crowd';
    this.material.positionNode = moved(this.bones, texels);
    const plain = looks.map(({ far }, i) => sharedBones(far, rigs[i]!));
    const batch = (mesh: NpcMesh,dna:BeingDna): CrowdBatch => {
      let material=this.material;
      if (!lighting && 'appearance' in dna && usesAnatomy(dna.appearance?.revision) && (options.materialMode === 'hybrid' || (options.materialMode === 'reduced' && mesh.level === 'far'))) {
        if(!this.previews.has(mesh.level)){
          const row=(varying((attribute('npcFrames','vec4') as Any).w) as Any).add(0.5);
          const variant=previewMaterial(row,options,false,mesh.level==='far');
          variant.positionNode=this.material.positionNode;
          this.previews.set(mesh.level,variant);
        }
        material=this.previews.get(mesh.level)!;
      }
      return new CrowdBatch(mesh,copies,material,castShadow,this,this.lit);
    };
    this.batches = looks.map(({ middle,dna }, i) => ({ middle: batch(middle,dna), far: batch(plain[i]!,dna) }));
    this.balls = looks.map(({ middle, motion }, i) => ballOf([middle, plain[i]!], motion, bakedTexels(rigs[i]!) * 4, bakedRows(this.motions[i]!)/BAKED_FRAMES));
    const sitters = looks.map(({ motion }, i) => ({ mesh: plain[i]!, motion, stride: bakedTexels(rigs[i]!) * 4, mover: this.motions[i]! }));
    this.pictures = new CrowdPictures(sitters, this.bones, texels, this.offsets, looks.length * copies);
    this.add(this.pictures.mesh);
  }

  /**
   * Photographs every look, for those farther off than `flat`. Call it once, when the crowd is made: it takes one
   * pass, and until it is done everybody keeps a body.
   */
  public paint(renderer: THREE.WebGPURenderer): Promise<void> {
    return this.lit ? Promise.resolve() : this.pictures.paint(renderer);
  }

  /** Lets somebody in. `palette` 0 is the look's own, others come from the options. */
  public join(look: number, palette = 0, phase = Math.random()): CrowdPerson {
    const motion = this.motions[look];
    if (!motion) throw new Error(`There is no look ${look} in this crowd.`);
    const row = palette === 0 ? look : this.motions.length + palette - 1;
    if (!(row in this.rows)) throw new Error(`There are no colours ${palette} in this crowd: it has ${this.rows.length - this.motions.length} besides those of its looks.`);
    if (this.people.length >= this.limit) throw new Error(`This crowd is full: it lets in ${this.limit}.`);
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
    // People are placed in the crowd's own space, so that is where they are looked for.
    this.updateWorldMatrix(true, false);
    this.toHere.copy(this.matrixWorld).invert();
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.toHere);
    this.toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.toClip, camera.coordinateSystem, camera.reversedDepth);
    const scale = this.matrixWorld.getMaxScaleOnAxis();
    this.left = { hidden: 0, culled: 0, gone: 0 };
    for (const { middle, far } of this.batches) {
      middle.begin();
      far.begin();
    }
    this.pictures.begin();
    for (const person of this.people) {
      person.advance(seconds);
      if (person.hidden) this.left.hidden += 1;
      else this.draw(person, scale);
    }
    for (const { middle, far } of this.batches) {
      middle.end();
      far.end();
    }
    this.pictures.end();
  }

  private draw(person: CrowdPerson, scale: number): void {
    const { eye, sphere } = this;
    const distance = Math.hypot(eye.x - person.x, eye.y - person.y - 1, eye.z - person.z) * scale;
    if (distance > this.gone) {
      this.left.gone += 1;
      person.tier = null;
      return;
    }
    const { middle, radius } = this.balls[person.look]!;
    const [c, s] = [Math.cos(person.yaw), Math.sin(person.yaw)];
    sphere.center.set(person.x + middle.x * c + middle.z * s, person.y + middle.y, person.z + middle.z * c - middle.x * s);
    // Shadows of people just out of sight are still seen near by.
    sphere.radius = radius + (distance < LIMITS.shadowWithin ? this.shadowRoom / scale : 0);
    if (!this.frustum.intersectsSphere(sphere)) {
      this.left.culled += 1;
      return;
    }
    const palette = this.rows[person.palette]!;
    person.tier = this.tierAt(distance, person.tier);
    if (person.tier === 'flat') {
      if (this.pictures.add({ look: person.look, palette, clip: person.doing, phase: person.phase, x: person.x, y: person.y, z: person.z, yaw: person.yaw }, eye)) return;
    }
    const { list, place, frames, light } = this.batches[person.look]![person.tier === 'middle' ? 'middle' : 'far'].next();
    list[place] = person.x;
    list[place + 1] = person.y;
    list[place + 2] = person.z;
    list[place + 3] = person.yaw;
    person.frames(list, frames, this.offsets[person.look]!);
    list[frames + 3] = palette;
    if (!this.lit) return;
    if (person.light) list.set(person.light, light);
    else list.fill(0, light, light + LIT);
  }

  /** How somebody is drawn at a distance: as before while they are within the band about a border. */
  private tierAt(distance: number, before: CrowdTier | null): CrowdTier {
    const beyond = (border: number, was: boolean): boolean => distance > border * (before === null ? 1 : was ? 1 - this.band : 1 + this.band);
    if (beyond(this.flat, before === 'flat')) return 'flat';
    return beyond(this.simpler, before !== 'middle') ? 'far' : 'middle';
  }

  /** What became of everybody in the last frame. The first six add up to `people`. */
  public get drawn(): CrowdCount {
    const batches = this.batches.flatMap(({ middle, far }) => [middle, far]);
    const sum = (list: readonly number[]): number => list.reduce((all, one) => all + one, 0);
    return {
      middle: sum(this.batches.map(({ middle }) => middle.count)), far: sum(this.batches.map(({ far }) => far.count)), flat: this.pictures.count, ...this.left,
      draws: sum(batches.map(({ draws }) => draws)) + (this.pictures.count > 0 ? 1 : 0), bytes: sum(batches.map(({ bytes }) => bytes))
    };
  }

  private disposed = false;

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const { middle, far } of this.batches) {
      middle.dispose();
      far.dispose();
    }
    this.pictures.dispose();
    this.material.dispose();
    for (const variant of this.previews.values()) variant.dispose();
    this.bones.dispose();
    for (const row of this.rows) npcLooks().release(row);
    this.removeFromParent();
  }
}

/** The surface of a person in the light its host reckons. */
function litMaterial(row: Any, lighting: NonNullable<NpcCrowdOptions['lighting']>): THREE.NodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial();
  const { color, emissive, height } = npcSurface(npcLooks().texture, row);
  const light = ['npcLight', 'npcLight2'].map((name) => varying(attribute(name, 'vec4'))) as [Any, Any];
  const seen = lighting({ color, emissive, normal: (bumped(height) as Any).transformDirection(cameraViewMatrix), light });
  material.colorNode = seen.color;
  if (seen.mask) material.maskNode = seen.mask;
  return material;
}

/** Round what a body does at every level, turned any way. */
function ballOf(meshes: readonly NpcMesh[], motion: Float32Array, stride: number, clips: number): Ball {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    const { min, max } = motionBounds(mesh, motion, stride, clips);
    box.expandByPoint(new THREE.Vector3(...min)).expandByPoint(new THREE.Vector3(...max));
  }
  const ball = box.getBoundingSphere(new THREE.Sphere());
  return { middle: ball.center, radius: ball.radius + LIMITS.margin };
}

/** The dual quaternions of all looks packed as RGBA16F (HalfFloat): 2 texels per bone, 75% smaller than 4x4 FP32 LBS. */
function motionTexture(looks: readonly CrowdLook[], rigs: readonly Rig[], texels: number, offsets: readonly number[], rows: number): THREE.DataTexture {
  const pages = Math.ceil(rows / PAGE);
  const height = Math.min(rows, PAGE);
  const width = pages * texels;
  const data = new Uint16Array(width * height * 4);
  looks.forEach(({ motion }, look) => {
    const own = bakedTexels(rigs[look]!) * 4;
    for (let row = 0; row < motion.length / own; row += 1) {
      const at = offsets[look]! + row;
      const srcBase = row * own;
      const dstBase = ((at % PAGE) * width + Math.floor(at / PAGE) * texels) * 4;
      for (let k = 0; k < own; k += 1) data[dstBase + k] = THREE.DataUtils.toHalfFloat(motion[srcBase + k]!);
    }
  });
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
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
