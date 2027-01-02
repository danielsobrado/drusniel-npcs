import * as THREE from 'three/webgpu';
import { Discard, Fn, abs, attribute, cos, float, floor, int, ivec2, max, min, mix, sign, sin, step, textureLoad, transformNormalToView, varying, vec2, vec3, vec4 } from 'three/tsl';
import { ZONE, type Zone } from '../body/MeshDraft';
import { BAKED_FRAMES, bakedRow } from '../motion/bakeMotion';
import type { Mover } from '../motion/Mover';
import { LOOK_MARKS } from '../look';
import type { NpcMesh } from '../NpcMesh';
import { bentByBones } from './crowdBones';
import { createNpcGeometry } from './geometry';
import { npcLooks } from './material';
import { compileFor, onTarget } from './renderState';

type Any = any;

/** A look of the crowd as it is photographed: its simplest body, at bones the motion texture knows. */
export interface Sitter {
  readonly mesh: NpcMesh;
  readonly motion: Float32Array;
  /** Floats to a moment of `motion`. */
  readonly stride: number;
  readonly mover: Mover;
}

/** Who is drawn as a picture, and where. */
export interface Seen {
  readonly look: number;
  readonly palette: number;
  readonly clip: string;
  readonly phase: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

const [WIDE, TALL] = [48, 64];
const BEARINGS = 12;
/** From where the pictures are taken: eye level, roof level, and high top-down/isometric elevation. */
const LIFTS = [0.05, 0.62, 1.18] as const;
/** Higher than this the ground plan shows, which no picture has. */
const HIGHEST = 1.4;
/** Standing, left stride, right stride, and gesturing/activity pose. */
const POSES: readonly (readonly [clip: string, phase: number])[] = [['idle', 0], ['walk', 0], ['walk', 0.5], ['talk', 0.25]];
const STEPS = [1, 0, 2, 0] as const;
const STANDING: ReadonlySet<string> = new Set(['idle', 'guard', 'alert']);
const GESTURING: ReadonlySet<string> = new Set(['talk', 'work', 'farm', 'hammer', 'dig', 'chop', 'sit']);
const STRIP = [BEARINGS * LIFTS.length * WIDE, POSES.length * TALL] as const;
/** Strips of looks above one another: old graphics cards end at 8192. */
const COLUMN = Math.floor(8192 / STRIP[1]);

const poseOf = (clip: string, phase: number): number =>
  STANDING.has(clip) ? 0 : GESTURING.has(clip) ? 3 : clip === 'walk' || clip === 'run' ? STEPS[Math.floor(phase * 4 + 0.5) % 4]! : -1;

const resolvedClip = (mover: Mover, clip: string): string => (mover.clips.includes(clip) ? clip : 'idle');

/** Half the width and half the height of the pictures of a look, and the height of their middle, in metres. */
type Size = readonly [across: number, up: number, middle: number];

/**
 * People so far away that a body is a waste: each look photographed from all round, in a few poses, and one square
 * to a person. The pictures hold what a surface is and which way it faces, not its colour, so that the light of the
 * scene falls on them and everybody keeps their own dyes.
 */
export class CrowdPictures {
  public readonly mesh: THREE.Mesh;
  public count = 0;
  private readonly target: THREE.RenderTarget;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly lists: Readonly<Record<'place' | 'tile' | 'size', THREE.InstancedBufferAttribute>>;
  private readonly material: THREE.MeshStandardNodeMaterial;
  private readonly sizes: readonly Size[];
  private painted = false;
  private closed = false;

  public constructor(private readonly sitters: readonly Sitter[], private readonly bones: THREE.DataTexture, private readonly texels: number, private readonly offsets: readonly number[], private readonly most: number) {
    this.sizes = sitters.map(sizeOf);
    this.target = new THREE.RenderTarget(Math.ceil(sitters.length / COLUMN) * STRIP[0], Math.min(sitters.length, COLUMN) * STRIP[1], { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const list = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.lists = { place: list(), tile: list(), size: list() };
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('npcPlace', this.lists.place);
    this.geometry.setAttribute('npcTile', this.lists.tile);
    this.geometry.setAttribute('npcSize', this.lists.size);
    this.material = pictured(this.target);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Takes the pictures, all in one go. Until then everybody keeps a body. */
  public async paint(renderer: THREE.WebGPURenderer): Promise<void> {
    const scene = new THREE.Scene();
    const material = photographic(this.bones, this.texels, this.target);
    this.sitters.forEach((sitter, look) => scene.add(this.sitting(sitter, look, material)));
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    try {
      await compileFor(renderer, this.target, scene, camera);
      if (this.closed) return;
      onTarget(renderer, this.target, () => {
        renderer.clear();
        renderer.render(scene, camera);
      });
      this.painted = !this.closed;
    } finally {
      scene.traverse((node) => (node as THREE.Mesh).geometry?.dispose());
      material.dispose();
    }
  }

  private sitting({ mesh, mover }: Sitter, look: number, material: THREE.Material): THREE.Mesh {
    const source = createNpcGeometry(mesh);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(source.index);
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', 'traits']) geometry.setAttribute(name, source.getAttribute(name));
    const [across, up, middle] = this.sizes[look]!;
    const shots: number[] = [];
    const views: number[] = [];
    POSES.forEach(([clip, phase], pose) => LIFTS.forEach((lift, l) => {
      for (let b = 0; b < BEARINGS; b += 1) {
        const row = this.offsets[look]! + bakedRow(mover, resolvedClip(mover, clip)) + Math.floor(phase * BAKED_FRAMES);
        shots.push(row, ...cornerOf(look, pose, l * BEARINGS + b), middle);
        views.push((b / BEARINGS) * Math.PI * 2, lift, across, up);
      }
    }));
    geometry.setAttribute('npcShot', new THREE.InstancedBufferAttribute(Float32Array.from(shots), 4));
    geometry.setAttribute('npcView', new THREE.InstancedBufferAttribute(Float32Array.from(views), 4));
    geometry.instanceCount = shots.length / 4;
    const drawn = new THREE.Mesh(geometry, material);
    drawn.frustumCulled = false;
    return drawn;
  }

  public begin(): void {
    this.count = 0;
  }

  /** Shows somebody as a picture. False when there is none of what they do, or of how they are seen. */
  public add({ look, palette, clip, phase, x, y, z, yaw }: Seen, eye: THREE.Vector3): boolean {
    const pose = poseOf(clip, phase);
    if (!this.painted || pose < 0 || this.count >= this.most) return false;
    const [across, up, middle] = this.sizes[look]!;
    const [dx, dy, dz] = [eye.x - x, eye.y - y - middle, eye.z - z];
    const lift = Math.atan2(dy, Math.hypot(dx, dz));
    if (lift > HIGHEST || lift < -0.4) return false;
    const turn = Math.atan2(dx, dz) - yaw;
    const bearing = ((Math.round((turn / (Math.PI * 2)) * BEARINGS) % BEARINGS) + BEARINGS) % BEARINGS;
    const level = lift > (LIFTS[1] + LIFTS[2]) / 2 ? 2 : lift > (LIFTS[0] + LIFTS[1]) / 2 ? 1 : 0;
    const at = this.count * 4;
    this.lists.place.array.set([x, y + middle, z, yaw], at);
    this.lists.tile.array.set([...cornerOf(look, pose, level * BEARINGS + bearing), palette, 0], at);
    this.lists.size.array.set([across, up, turn + yaw, lift], at);
    this.count += 1;
    return true;
  }

  public end(): void {
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (this.count === 0) return;
    for (const list of Object.values(this.lists)) {
      list.clearUpdateRanges();
      list.addUpdateRange(0, this.count * 4);
      list.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.closed = true;
    this.geometry.dispose();
    this.material.dispose();
    this.target.dispose();
  }
}

const cornerOf = (look: number, pose: number, view: number): [number, number] => [Math.floor(look / COLUMN) * STRIP[0] + view * WIDE, (look % COLUMN) * STRIP[1] + pose * TALL];

/** Room for the body in every pose and from every side, whatever it carries. */
function sizeOf({ mesh, motion, stride, mover }: Sitter): Size {
  let [out, low, high] = [0, Infinity, -Infinity];
  for (const [clip, phase] of POSES) {
    const row = (bakedRow(mover, resolvedClip(mover, clip)) + Math.floor(phase * BAKED_FRAMES)) * stride;
    for (let i = 0; i < mesh.position.length / 3; i += 1) {
      let b0x = 0, b0y = 0, b0z = 0, b0w = 0;
      let bex = 0, bey = 0, bez = 0, bew = 0;
      let refX = 0, refY = 0, refZ = 0, refW = 0, hasRef = false;
      for (let k = i * 4; k < i * 4 + 4; k += 1) {
        const share = mesh.skinWeight[k]!;
        if (share === 0) continue;
        const m = row + mesh.skinIndex[k]! * 8;
        const rx = motion[m]!, ry = motion[m + 1]!, rz = motion[m + 2]!, rw = motion[m + 3]!;
        const dx = motion[m + 4]!, dy = motion[m + 5]!, dz = motion[m + 6]!, dw = motion[m + 7]!;
        let w = share;
        if (!hasRef) {
          refX = rx; refY = ry; refZ = rz; refW = rw; hasRef = true;
        } else if (refX * rx + refY * ry + refZ * rz + refW * rw < 0) {
          w = -share;
        }
        b0x += rx * w; b0y += ry * w; b0z += rz * w; b0w += rw * w;
        bex += dx * w; bey += dy * w; bez += dz * w; bew += dw * w;
      }
      const inv = 1 / Math.max(Math.hypot(b0x, b0y, b0z, b0w), 1e-6);
      const qx = b0x * inv, qy = b0y * inv, qz = b0z * inv, qw = b0w * inv;
      const ex = bex * inv, ey = bey * inv, ez = bez * inv, ew = bew * inv;
      const tx = 2 * (qw * ex - ew * qx + qy * ez - qz * ey);
      const ty = 2 * (qw * ey - ew * qy + qz * ex - qx * ez);
      const tz = 2 * (qw * ez - ew * qz + qx * ey - qy * ex);
      const vx = mesh.position[i * 3]!, vy = mesh.position[i * 3 + 1]!, vz = mesh.position[i * 3 + 2]!;
      const cx = qy * vz - qz * vy + qw * vx;
      const cy = qz * vx - qx * vz + qw * vy;
      const cz = qx * vy - qy * vx + qw * vz;
      const px = vx + 2 * (qy * cz - qz * cy) + tx;
      const py = vy + 2 * (qz * cx - qx * cz) + ty;
      const pz = vz + 2 * (qx * cy - qy * cx) + tz;
      out = Math.max(out, Math.hypot(px, pz));
      low = Math.min(low, py);
      high = Math.max(high, py);
    }
  }
  const half = (high - low) / 2;
  const up = Math.max(...LIFTS.map((lift) => half * Math.cos(lift) + out * Math.sin(lift)));
  return [out * (1 + 3 / WIDE), up * (1 + 3 / TALL), (low + high) / 2];
}

/** Which ways are right and up for whoever looks from a bearing and a lift. */
function facing(bearing: Any, lift: Any): { readonly right: Any; readonly up: Any; readonly towards: Any } {
  const [s, c, h, v] = [sin(bearing), cos(bearing), cos(lift), sin(lift)] as Any[];
  return { right: vec3(c, 0, s.negate()), up: vec3(s.mul(v).negate(), h, c.mul(v).negate()), towards: vec3(s.mul(h), v, c.mul(h)) };
}

/** Draws every view of a body into its own corner of the sheet: zone, shade, and the normal folded into two numbers. */
function photographic(bones: THREE.DataTexture, texels: number, sheet: THREE.RenderTarget): THREE.Material {
  const [shot, view, traits] = [attribute('npcShot', 'vec4'), attribute('npcView', 'vec4'), varying(attribute('traits', 'vec4'))] as Any[];
  const { p, n } = bentByBones(bones, texels, shot.x, shot.x, float(0));
  const { right, up, towards } = facing(view.x, view.y);
  const from = p.sub(vec3(0, shot.w, 0)) as Any;
  const u = from.dot(right).div(view.z).mul(0.5).add(0.5);
  const v = from.dot(up).div(view.w).mul(-0.5).add(0.5);
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending });
  material.vertexNode = vec4(shot.y.add(u.mul(WIDE)).div(sheet.width).mul(2).sub(1), float(1).sub(shot.z.add(v.mul(TALL)).div(sheet.height).mul(2)), float(0.5).sub(from.dot(towards).div(max(view.z, view.w).mul(5))), 1);
  const [normal, toEye] = [varying(n), varying(towards)] as Any[];
  material.fragmentNode = Fn(() => {
    // Cloth is one sheet: seen from behind, it faces the other way.
    const out = normal.normalize().mul(mix(-1, 1, step(0, normal.dot(toEye)))).toVar();
    const folded = out.div(abs(out.x).add(abs(out.y)).add(abs(out.z))) as Any;
    const over = float(1).sub(abs(folded.yx)).mul(mix(vec2(-1), vec2(1), step(0, folded.xy)));
    const flat = mix(over, folded.xy, step(0, folded.z)) as Any;
    return vec4(shownZone(traits).add(1).div(255), traits.y, flat.mul(0.5).add(0.5));
  })();
  return material;
}

/** The zone a point has from afar: hems are trimming, and the pale side of an animal is its belly. */
function shownZone(traits: Any): Any {
  const zone = floor(traits.x.add(0.5)) as Any;
  const is = (id: Zone): Any => step(abs(zone.sub(ZONE[id])), 0.5);
  const hem = max(is('main'), is('second')).mul(step(0.5, traits.w));
  const belly = max(is('fur'), is('scale')).mul(step(0.5, traits.w));
  return mix(mix(zone, ZONE.trim, hem), ZONE.under, belly);
}

/** Puts a picture back into the light: colours from the look table, the normal turned with the person. */
function pictured(sheet: THREE.RenderTarget): THREE.MeshStandardNodeMaterial {
  const [place, tile, size] = [attribute('npcPlace', 'vec4'), attribute('npcTile', 'vec4'), attribute('npcSize', 'vec4')] as Any[];
  const corner = attribute('position', 'vec3') as Any;
  const { right, up } = facing(size.z, size.w);
  const material = new THREE.MeshStandardNodeMaterial();
  material.name = 'npc-crowd-pictures';
  material.positionNode = place.xyz.add(right.mul(corner.x.mul(size.x))).add(up.mul(corner.y.mul(size.y)));
  const [on, own] = [varying(corner.xy.mul(0.5).add(0.5)), varying(vec4(tile.xyz, place.w))] as Any[];
  const pixel = ivec2(int(own.x.add(0.5).floor().add(min(on.x.mul(WIDE).floor(), WIDE - 1))), int(own.y.add(0.5).floor().add(min(float(1).sub(on.y).mul(TALL).floor(), TALL - 1)))) as Any;
  const texel = textureLoad(sheet.texture, pixel) as Any;
  const zone = floor(texel.r.mul(255).add(0.5)).sub(1);
  const look = (index: Any): Any => textureLoad(npcLooks().texture, ivec2(int(index.add(0.5)), int(own.z.add(0.5))));
  const row = look(zone.max(0));
  const is = (id: Zone): Any => step(abs(zone.sub(ZONE[id])), 0.5);
  material.colorNode = Fn(() => {
    Discard(zone.lessThan(0));
    // The stripes and checks of the second dye, as the eye mixes them from afar.
    const figured = is('main').mul(step(0.5, look(float(LOOK_MARKS)).z)).mul(0.24);
    // And the markings of a hide: bands, spots, patches, a saddle.
    const kind = look(float(LOOK_MARKS)).z as Any;
    const chosen = (index: number, share: number): Any => step(abs(kind.sub(index)), 0.5).mul(share);
    const marked = max(is('fur'), is('scale')).mul(chosen(1, 0.3).add(chosen(2, 0.2)).add(chosen(3, 0.5)).add(chosen(4, 0.4)));
    return mix(mix(row.rgb, look(float(ZONE.second)).rgb, figured), look(float(ZONE.hair)).rgb, marked).mul(mix(1, texel.g, 0.86)).mul(0.96);
  })();
  material.roughnessNode = row.a;
  material.metalnessNode = is('metal').mul(0.86);
  material.emissiveNode = row.rgb.mul(is('glow')).mul(2.6);
  const flat = texel.ba.mul(2).sub(1) as Any;
  const deep = float(1).sub(abs(flat.x)).sub(abs(flat.y));
  const under = max(deep.negate(), 0);
  const n = vec3(flat.x.sub(sign(flat.x).mul(under)), flat.y.sub(sign(flat.y).mul(under)), deep).normalize() as Any;
  const [c, s] = [cos(own.w), sin(own.w)] as Any[];
  material.normalNode = transformNormalToView(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))));
  return material;
}
