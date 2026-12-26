import type { App } from '../app/App';
import { lookOf, startProject } from '../app/Project';
import { normalizeNpcRecipe } from '../library/index';
import { NPC_PRESETS, presetRecipe } from '../library/presets';

const PIXELS = 224;

/**
 * Pictures every trade and hands each picture to the dev server, which keeps it in public/thumbnails.
 * `only` is empty for all, `missing` for those without a picture, or a list of ids.
 */
export async function renderThumbnails(app: App, only: string): Promise<void> {
  const { stage, person, view } = app.tools;
  const kept = only === 'missing' ? await (await fetch('/__thumbnail/')).json() as string[] : [];
  const wanted = NPC_PRESETS.filter(({ id }) => only === '' || (only === 'missing' ? !kept.includes(id) : only.split(',').includes(id)));
  stage.setLook({ ...startProject().scene, ...lookOf('studio') });
  person.setPlaying({ clip: 'idle', speed: 1, still: true, moment: 0.12, watch: false });
  let left = wanted.length;
  for (const { id } of wanted) {
    await person.show(normalizeNpcRecipe(presetRecipe(id, `portrait-${id}`)), 'near');
    person.setVisible(true);
    const answer = await fetch(`/__thumbnail/${id}`, { method: 'POST', body: await stage.portrait(() => view(false, 0.4, 0.06), PIXELS) });
    if (!answer.ok) throw new Error(`The picture of ${id} was not kept.`);
    left -= 1;
    document.title = left > 0 ? `${left} pictures left` : 'Pictures done';
  }
}
