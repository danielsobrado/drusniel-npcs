import type { CreatureDna } from '../creatures/CreatureDna';
import type { CreatureClip } from '../creatures/CreatureMotion';
import type { NpcMesh } from '../NpcMesh';
import { BeingObject, type Act, type NpcObjectOptions } from './BeingObject';
import { npcLooks } from './material';

export type CreatureAct = Act<CreatureClip>;

/** An animal or a monster on stage. */
export class CreatureObject extends BeingObject<CreatureDna, CreatureClip> {
  public constructor(dna: CreatureDna, mesh: NpcMesh, options?: NpcObjectOptions) {
    super(dna, mesh, options);
    this.name = 'creature';
  }

  /** New colours and dirt on the same body. */
  public repaint(dna: CreatureDna): void {
    this.being = { ...this.being, palette: dna.palette, hide: dna.hide };
    npcLooks().write(this.row, this.being);
  }
}
