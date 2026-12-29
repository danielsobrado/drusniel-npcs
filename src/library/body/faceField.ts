import { usesAnatomy } from '../NpcRecipe';
import { portraitShift } from './portraitShift';
import art from '../../config/appearance.generated.json';
import { axisAngle, rotate } from '../vec';
import { jointOf } from '../rig/Frame';
import { resolveHeadLandmarks } from './landmarks';
import type { Chart } from './MeshDraft';
import type { NpcMesh } from '../NpcMesh';
import type { NpcDna } from '../NpcDna';
import { buildFrame, signOf, type Frame } from '../rig/Frame';
import { add, dot, length, normalize, scale, sub, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { HeadShape, type FaceMarks } from './HeadShape';

/** A soft pull on everything about a point of the head, in heads: skin, brows and beard go along together. */
interface Pull {
  readonly at: Vec3;
  readonly wide: Vec3;
  readonly by: Vec3;
}

export const NPC_MOODS = ['calm', 'smile', 'sad', 'angry', 'surprised', 'pained', 'round', 'wide'] as const;
/** Faces somebody can make. `round` and `wide` are the lips of an o and an e. */
export type NpcMood = (typeof NPC_MOODS)[number];

/** What bones add to a face: how far the jaw drops and the lids close. */
export const MOOD_BONES: Readonly<Record<NpcMood, { readonly jaw: number; readonly lids: number }>> = {
  calm: { jaw: 0, lids: 0 }, smile: { jaw: 0.06, lids: 0.12 }, sad: { jaw: 0, lids: 0.22 }, angry: { jaw: 0.05, lids: 0.1 },
  surprised: { jaw: 0.42, lids: -0.16 }, pained: { jaw: 0.3, lids: 0.6 }, round: { jaw: 0.35, lids: 0 }, wide: { jaw: 0.22, lids: 0 }
};

/** The same pull on both sides, mirrored. */
const both = ({ at, wide, by }: Pull): Pull[] => [1, -1].map((sign) => ({ at: [at[0] * sign, at[1], at[2]], wide, by: [by[0] * sign, by[1], by[2]] }));

function pullsOf(mood: NpcMood, { eyeX, mouthY, mouthHalf }: FaceMarks): Pull[] {
  const corner = (x: number, y: number, z: number): Pull[] => both({ at: [mouthHalf, mouthY, 0.29], wide: [0.036, 0.036, 0.12], by: [x, y, z] });
  const cheek = (y: number, z: number): Pull[] => both({ at: [0.16, -0.13, 0.24], wide: [0.07, 0.06, 0.12], by: [0, y, z] });
  const innerBrow = (x: number, y: number): Pull[] => both({ at: [eyeX * 0.5, 0.09, 0.32], wide: [0.045, 0.045, 0.12], by: [x, y, 0] });
  const outerBrow = (y: number): Pull[] => both({ at: [eyeX * 1.45, 0.095, 0.27], wide: [0.06, 0.045, 0.14], by: [0, y, 0] });
  const lips = (x: number, z: number): Pull[] => [...both({ at: [mouthHalf * 0.8, mouthY, 0.3], wide: [0.045, 0.05, 0.12], by: [x, 0, 0] }), { at: [0, mouthY, 0.33], wide: [0.05, 0.045, 0.12], by: [0, 0, z] }];
  const upperLip = (y: number): Pull => ({ at: [0, mouthY + 0.028, 0.32], wide: [0.08, 0.022, 0.1], by: [0, y, 0] });
  switch (mood) {
    case 'calm': return [];
    case 'smile': return [...corner(0.03, 0.044, -0.014), ...cheek(0.026, 0.024), ...outerBrow(0.012), ...innerBrow(0, 0.01), { at: [0, mouthY - 0.02, 0.32], wide: [0.06, 0.04, 0.12], by: [0, -0.008, -0.004] }];
    case 'sad': return [...corner(0.002, -0.024, -0.004), ...innerBrow(-0.004, 0.026), ...outerBrow(-0.012), ...cheek(-0.006, 0)];
    case 'angry': return [...innerBrow(-0.012, -0.03), ...outerBrow(0.012), ...corner(0.004, -0.012, 0), upperLip(0.008)];
    case 'surprised': return [...innerBrow(0, 0.034), ...outerBrow(0.034), ...lips(-0.008, 0.004)];
    case 'pained': return [...innerBrow(-0.012, -0.006), ...outerBrow(-0.016), ...corner(0.02, -0.004, -0.006), ...cheek(0.022, 0.012), upperLip(0.012)];
    case 'round': return lips(-0.034, 0.028);
    case 'wide': return [...corner(0.032, 0.006, -0.01), ...cheek(0.006, 0.006)];
  }
}

const shareAt = ({ at, wide }: Pull, p: Vec3): number => Math.exp(-(((p[0] - at[0]) / wide[0]) ** 2) - ((p[1] - at[1]) / wide[1]) ** 2 - ((p[2] - at[2]) / wide[2]) ** 2);

const moved = (pulls: readonly Pull[], p: Vec3): Vec3 => pulls.reduce<Vec3>((sum, pull) => {
  const share = shareAt(pull, p);
  return share < 0.004 ? sum : add(sum, scale(pull.by, share));
}, [0, 0, 0]);

/** The normal after a pull: it leans away from where the pull grows. */
function tilted(pulls: readonly Pull[], p: Vec3, n: Vec3): Vec3 {
  let next = n;
  for (const pull of pulls) {
    const share = shareAt(pull, p);
    if (share < 0.004) continue;
    const slope = [0, 1, 2].map((k) => (-2 * (p[k]! - pull.at[k]!) * share) / pull.wide[k]! ** 2) as unknown as Vec3;
    next = sub(next, scale(slope, dot(pull.by, n)));
  }
  return normalize(next);
}

/** Farther than this from the middle of the head, in heads, nothing belongs to a face. */
const REACH = 0.72;
const inHead = (frame: Frame, position: ArrayLike<number>, i: number): Vec3 | null => {
  const p = scale(sub([position[i]!, position[i + 1]!, position[i + 2]!], frame.headCentre), 1 / frame.headHeight);
  return p[0] ** 2 + p[1] ** 2 + p[2] ** 2 < REACH * REACH ? p : null;
};

function softVertices(charts: readonly Chart[] | undefined, count: number): Uint8Array | undefined {
  if (!charts?.some(c => c.role)) return;
  const mask = new Uint8Array(count);
  for (const { role, start, count } of charts) {
    if (role === 'face' || role === 'lip' || role === 'brow' || role === 'beard' || role === 'mouth') mask.fill(1, start, start + count);
  }
  return mask;
}

/** No face is its own mirror image: the nose leans, one brow and one corner of the mouth sit higher. */
export function shapeFace(figure: Figure): void {
  if (figure.head.form) return;
  const { dna, frame, draft } = figure;
  const { uneven } = dna.marks;
  if (uneven < 0.01) return;
  const draw = crookedness(figure);
  const pulls: Pull[] = [
    { at: [0, -0.13, 0.4], wide: [0.07, 0.08, 0.12], by: [0.03 * draw() * uneven, 0, 0] },
    { at: [0.07 * draw(), -0.292, 0.3], wide: [0.05, 0.05, 0.14], by: [0, 0.024 * draw() * uneven, 0] },
    { at: [0.12 * draw(), 0.1, 0.3], wide: [0.08, 0.05, 0.14], by: [0, 0.026 * draw() * uneven, 0] },
    { at: [0, -0.42, 0.12], wide: [0.24, 0.13, 0.24], by: [0.03 * draw() * uneven, 0, 0] },
    { at: [0.34 * draw(), -0.05, -0.05], wide: [0.1, 0.14, 0.16], by: [0, 0.035 * draw() * uneven, 0] }
  ];
  const mask = softVertices(draft.charts, draft.vertices);
  for (let i = 0; i < draft.position.length; i += 3) {
    if (mask && !mask[i / 3]) continue;
    const p = inHead(frame, draft.position, i);
    if (!p) continue;
    const by = moved(pulls, p);
    if (by[0] === 0 && by[1] === 0 && by[2] === 0) continue;
    const n = tilted(pulls, p, [draft.normal[i]!, draft.normal[i + 1]!, draft.normal[i + 2]!]);
    for (let k = 0; k < 3; k += 1) {
      draft.position[i + k]! += by[k]! * frame.headHeight;
      draft.normal[i + k] = n[k]!;
    }
  }
}

/** Numbers of -1 to 1 that are never close to nothing, so that a crooked face is crooked everywhere a little. */
function crookedness(figure: Figure): () => number {
  const stream = figure.random('uneven');
  return () => (stream.next() < 0.5 ? -1 : 1) * stream.between(0.45, 1);
}

/** How a mood moves the vertices of a face: only those that move, each with where it goes and how its normal turns. */
export interface FaceShift {
  readonly vertices: Uint32Array;
  readonly position: Float32Array;
  readonly normal: Float32Array;
}

/** Works out a mood for a body that is built. Faces of all shapes take the same moods: they hang on the marks of the head. */
export function moodShift(dna: NpcDna, mesh: Pick<NpcMesh, 'position' | 'normal'> & Partial<Pick<NpcMesh, 'charts' | 'expressions'>>, mood: NpcMood): FaceShift {
  const cached = mesh.expressions?.[mood];
  if (cached) return cached;
  if (usesAnatomy(dna.appearance?.revision)) return portraitShift(dna,mesh,mood);
  const frame = buildFrame(dna.body);
  const pulls = pullsOf(mood, new HeadShape(frame, dna.face, dna.appearance).marks);
  const [vertices, position, normal]: [number[], number[], number[]] = [[], [], []];
  const mask = softVertices(mesh.charts, mesh.position.length / 3);
  for (let i = 0; pulls.length > 0 && i < mesh.position.length; i += 3) {
    if (mask && !mask[i / 3]) continue;
    const p = inHead(frame, mesh.position, i);
    if (!p || p[2] < -0.05) continue;
    const by = moved(pulls, p);
    if (Math.abs(by[0]) + Math.abs(by[1]) + Math.abs(by[2]) < 0.0004) continue;
    const n: Vec3 = [mesh.normal[i]!, mesh.normal[i + 1]!, mesh.normal[i + 2]!];
    const turned = sub(tilted(pulls, p, n), n);
    vertices.push(i / 3);
    position.push(...scale(by, frame.headHeight));
    normal.push(...turned);
  }
  return { vertices: Uint32Array.from(vertices), position: Float32Array.from(position), normal: Float32Array.from(normal) };
}

/** Which side of somebody a mark such as `patchLeft` is on. */
export const sideOf = (mark: string): 1 | -1 | 0 => (mark.endsWith('Left') || mark === 'left' ? signOf('Left') : mark.endsWith('Right') || mark === 'right' ? signOf('Right') : 0);

/** Inverse lid rotation leaves the two rims coincident after skinning. */
export function closureShift(dna: NpcDna, mesh: NpcMesh): FaceShift {
  if (mesh.expressions?.blink) return mesh.expressions.blink;
  if (usesAnatomy(dna.appearance?.revision)) return portraitShift(dna,mesh,'blink');
  const vertices: number[] = [], position: number[] = [], normal: number[] = [];
  const lids = mesh.charts.filter(c => c.role === 'lid');
  if (mesh.level === 'near' && dna.appearance && lids.length === 4) {
    const { frame } = resolveHeadLandmarks(dna);
    const inverse = axisAngle([1, 0, 0], -art.face.lidArc);
    const xyz = (list: Float32Array, id: number): Vec3 => [list[id*3]!, list[id*3+1]!, list[id*3+2]!];
    for (const [i, side] of ['Left', 'Right'].entries()) {
      const top = lids[i*2]!, bottom = lids[i*2+1]!;
      const pivot = jointOf(frame, side + 'Lid');
      const width = top.columns! + 1;
      for (let col = 0; col < width; col++) {
        const first = top.start + col;
        const last = bottom.start + bottom.count - width + col;
        const rest = sub(xyz(mesh.position,last),pivot);
        const topRay = sub(xyz(mesh.position,first),pivot);
        const closed = scale(normalize(add(scale(rest,1-art.face.lowerLidShare),scale(topRay,art.face.lowerLidShare))),length(rest));
        const target = add(pivot, rotate(inverse, closed));
        const offset = sub(target, xyz(mesh.position,first));
        const turn = sub(rotate(inverse, normalize(closed)), xyz(mesh.normal,first));
        for (let row = 0; row < top.count / width - 1; row++) {
          const falloff = (1 - row / (top.count / width - 1)) ** 2;
          vertices.push(first + row * width);
          position.push(...scale(offset, falloff));
          normal.push(...scale(turn, falloff));
          vertices.push(last - row * width);
          position.push(...scale(sub(closed,rest),falloff));
          normal.push(...scale(sub(normalize(closed),xyz(mesh.normal,last)),falloff));
        }
      }
    }
  }
  return { vertices: Uint32Array.from(vertices), position: Float32Array.from(position), normal: Float32Array.from(normal) };
}
