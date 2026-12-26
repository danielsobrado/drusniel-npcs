import type { App } from '../app/App';
import { lookOf, startProject } from '../app/Project';
import { CREATURE_KINDS, normalizeCreatureRecipe, normalizeNpcRecipe } from '../library/index';
import { NPC_PRESETS, presetRecipe } from '../library/presets';

const PIXELS = 224;

/**
 * Pictures every trade and creature and hands each picture to the dev server, which keeps it in public/thumbnails.
 * `only` is empty for all, `missing` for those without a picture, or a list of ids.
 */
export async function renderThumbnails(app: App, only: string): Promise<void> {
  const { stage, person, creature, view } = app.tools;
  const kept = only === 'missing' ? await (await fetch('/__thumbnail/')).json() as string[] : [];
  const chosen = (id: string): boolean => only === '' || (only === 'missing' ? !kept.includes(id) : only.split(',').includes(id));
  const wanted = NPC_PRESETS.filter(({ id }) => chosen(id));
  const kinds = CREATURE_KINDS.filter((kind) => chosen(`creature-${kind}`));
  stage.setLook({ ...startProject().scene, ...lookOf('studio') });
  const playing = { ...startProject().playing, still: true, moment: 0.12, watch: false };
  person.setPlaying(playing);
  creature.setPlaying(playing);
  let left = wanted.length + kinds.length;
  const keep = async (id: string, picture: Blob): Promise<void> => {
    const answer = await fetch(`/__thumbnail/${id}`, { method: 'POST', body: picture });
    if (!answer.ok) throw new Error(`The picture of ${id} was not kept.`);
    left -= 1;
    document.title = left > 0 ? `${left} pictures left` : 'Pictures done';
  };
  for (const { id } of wanted) {
    await person.show(normalizeNpcRecipe(presetRecipe(id, `portrait-${id}`)), 'near');
    person.setVisible(true);
    await keep(id, await stage.portrait(() => view(false, 0.4, 0.06), PIXELS));
  }
  person.setVisible(false);
  for (const kind of kinds) {
    await creature.show(normalizeCreatureRecipe({ creatureId: `portrait-${kind}`, kind }), 'near');
    creature.setVisible(true);
    await keep(`creature-${kind}`, await stage.portrait(() => stage.viewOf(creature.boxOf('whole'), 0.85, 0.08), PIXELS));
  }
}
