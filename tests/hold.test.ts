import { expect, it } from 'vitest';
import { RACE_IDS, normalizeNpcRecipe } from '../src/library';
import { buildNpcMesh } from '../src/library/NpcMesh';
import { resolveNpc } from '../src/library/resolveNpc';
import { LEVEL_BONES, boneIndex } from '../src/library/rig/bones';
import { resolveHeadLandmarks } from '../src/library/body/landmarks';
import { gripPoint, heldSpace, holdOf } from '../src/library/rig/hold';
import { along, cross, dot, length, normalize, sub, type Vec3 } from '../src/library/vec';

/** Shares of a circle round what is held, in twelfths, in which there is some of the hand close by. */
function grasp(race: (typeof RACE_IDS)[number], tool: 'basket' | 'lantern' | 'none', bare: 'basket' | 'lantern' = 'basket'): number {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: `hold-${race}`, race, overrides: { wear: { left: tool, hands: 'bare' } } }));
  const mesh = buildNpcMesh(dna, 'middle');
  const { frame } = resolveHeadLandmarks(dna);
  const hand = LEVEL_BONES.middle.indexOf(boneIndex('LeftHand'));
  const centre = gripPoint(frame, 'Left');
  const held = tool === 'none' ? bare : tool;
  const shaft = normalize(heldSpace(frame, 'Left', holdOf(held)).way([1, 0, 0]));
  const first = normalize(cross(shaft, Math.abs(shaft[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const second = cross(shaft, first);
  const seen = new Set<number>();
  for (let i = 0; i < mesh.position.length / 3; i += 1) {
    if (mesh.traits[i * 4] !== 0 || mesh.skinIndex[i * 4] !== hand) continue;
    const from = sub([...mesh.position.slice(i * 3, i * 3 + 3)] as unknown as Vec3, centre);
    const across = along(from, shaft, -dot(from, shaft));
    if (length(across) < 0.2 * frame.handLength) seen.add(Math.floor((Math.atan2(dot(across, second), dot(across, first)) / (2 * Math.PI) + 0.5) * 11.999));
  }
  return seen.size;
}

it.each(RACE_IDS)('closes the fingers of a %s round a handle from the middle level on', (race) => {
  expect(grasp(race, 'basket')).toBeGreaterThanOrEqual(9);
  expect(grasp(race, 'lantern')).toBeGreaterThanOrEqual(9);
  expect(grasp(race, 'none')).toBeLessThan(grasp(race, 'basket'));
});
