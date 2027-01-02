import type { NpcDna } from './NpcDna';
import { tissueOf } from './body/tissue';
import { detailOf } from './body/detail';
import { Figure } from './body/Figure';
import { buildHead } from './body/buildHead';
import { buildHair } from './body/hair';
import type { Chart, MeshDraft } from './body/MeshDraft';
import { shapeFace, type FaceShift, type NpcMood } from './body/faceField';
import { buildGear } from './clothes/gear';
import { HAIR_UNDER, buildHeadwear } from './clothes/headwear';
import { buildLegs } from './clothes/legs';
import { buildLowerBody } from './body/lowerBody';
import { buildArms, buildOuter } from './clothes/outer';
import { buildTop } from './clothes/tops';
import { restOffsets } from './rig/Frame';
import type { NpcLevel } from './rig/bones';
import type { Rig } from './rig/Rig';
import type { Vec3 } from './vec';

/** One body with all it wears, in one surface: a single draw call. Metres, feet on y = 0, looking along +z. */
export interface NpcMesh {
  readonly level: NpcLevel;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Metres along the surface, so that a weave is as fine on a sleeve as on a skirt. */
  readonly uv: Float32Array;
  /** Places in `levels[level]` of the rig. */
  readonly skinIndex: Uint8Array;
  readonly skinWeight: Float32Array;
  /** Zone, light that reaches it, flush of skin or rings of mail, and trimmed edge. */
  readonly tissue?: Uint8Array;
  readonly detail?: Uint8Array;
  readonly expressions?: Partial<Record<NpcMood | 'blink', FaceShift>>;
  readonly traits: Float32Array;
  readonly index: Uint32Array;
  readonly charts: readonly Chart[];
  readonly bounds: { readonly min: Vec3; readonly max: Vec3 };
}

function boundsOf(position: Float32Array): NpcMesh['bounds'] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i += 1) {
    const k = i % 3;
    min[k] = Math.min(min[k]!, position[i]!);
    max[k] = Math.max(max[k]!, position[i]!);
  }
  return { min, max };
}

/** What was drafted as lists that a graphics card can take, with bones numbered as the level does. */
export function finishMesh(draft: MeshDraft, { maps }: Rig, level: NpcLevel): NpcMesh {
  const position = Float32Array.from(draft.position);
  const map = maps[level];
  return {
    level, position,
    normal: Float32Array.from(draft.normal), uv: Float32Array.from(draft.uv),
    skinIndex: Uint8Array.from(draft.skinIndex, (bone) => map[bone]!), skinWeight: Float32Array.from(draft.skinWeight),
    traits: Float32Array.from(draft.traits), index: Uint32Array.from(draft.index),
    charts: draft.charts, bounds: boundsOf(position)
  };
}

/** Builds somebody at one level of detail. Every level is made from the same functions, never reduced from another. */
export function buildNpcMesh(dna: NpcDna, level: NpcLevel = 'near'): NpcMesh {
  const figure = new Figure(dna, level);
  buildHead(figure);
  figure.draft.role = 'garment';
  const { cover, bareArm } = buildTop(figure);
  figure.cover = cover;
  if (dna.body.form) buildLowerBody(figure);
  else buildLegs(figure, cover.cut.hem);
  buildArms(figure, bareArm);
  buildOuter(figure, cover);
  figure.draft.role = 'hair';
  buildHair(figure, HAIR_UNDER[dna.wear.head]);
  figure.draft.role = HAIR_UNDER[dna.wear.head] === 'covered' ? 'hood' : 'headwear';
  buildHeadwear(figure);
  figure.draft.role = 'tool';
  buildGear(figure);
  figure.finishGroom?.();
  shapeFace(figure);
  const mesh = finishMesh(figure.draft, figure.frame.rig, level);
  return dna.appearance ? { ...mesh, detail: detailOf(figure, mesh), ...(dna.appearance.revision===4 && level==='near'?{tissue:tissueOf(figure,mesh)}:{}) } : mesh;
}

/** Joints of somebody's skeleton from their parents, 3 numbers to a bone. */
export const buildNpcRest = (dna: NpcDna): Float32Array => ((frame) => restOffsets(frame.joints, frame.rig))(new Figure(dna, 'far').frame);
