import { finishMesh, type NpcMesh } from '../NpcMesh';
import type { NpcLevel } from '../rig/Rig';
import { Beast } from './Beast';
import { buildBody } from './buildBody';
import { buildCreatureHead } from './buildCreatureHead';
import { buildTrimmings } from './buildTrimmings';
import type { CreatureDna } from './CreatureDna';

/** Builds a creature at one level of detail, in one surface like a person's. */
export function buildCreatureMesh(dna: CreatureDna, level: NpcLevel = 'near'): NpcMesh {
  const beast = new Beast(dna, level);
  buildBody(beast);
  buildCreatureHead(beast);
  buildTrimmings(beast);
  return finishMesh(beast.draft, beast.frame.rig, level);
}
