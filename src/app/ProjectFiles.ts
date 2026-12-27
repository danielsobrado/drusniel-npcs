import type * as THREE from 'three/webgpu';
import { isCreatureRecipe, parseBeing, serializeBeing } from '../library/index';
import { exportNpcGlb, type NpcBuilder } from '../library/three/index';
import { downloadBlob, downloadJson, readFileAsText } from '../utils/download';
import { ExportSession } from './ExportSession';
import { finishInWorker } from './pack/finishInWorker';
import { packInWorker } from './pack/packInWorker';
import { normalizeProject, presetLabel, shownRecipe, type Project } from './Project';
import { createShareLink } from './ShareLink';

/** Everything that leaves the Lab as a file or a link, and comes back. */
export class ProjectFiles {
  public constructor(private readonly renderer: THREE.WebGPURenderer, private readonly project: () => Project) {}

  public name(): string {
    const { mode, plaza, recipe, subject, creature } = this.project();
    if (mode === 'plaza') return `${plaza.culture}-plaza-${plaza.seed}`;
    if (subject === 'creature') return `${creature.kind}-${creature.seedSalt}`;
    return `${recipe.race}-${recipe.context.profession}-${recipe.seedSalt}`.toLowerCase();
  }

  /** What to tell afterwards, or nothing. */
  public async share(): Promise<string> {
    const project = this.project();
    const link = await createShareLink(window.location.href, project);
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: presetLabel(project), url: link }).catch((error: unknown) => {
        if ((error as DOMException).name !== 'AbortError') throw error;
      });
      return '';
    }
    await navigator.clipboard.writeText(link);
    return 'Link copied.';
  }

  public save(): void {
    downloadJson(this.project(), `${this.name()}.project.json`);
  }

  public saveRecipe(): void {
    downloadBlob(new Blob([serializeBeing(shownRecipe(this.project()))], { type: 'application/json' }), `${this.name()}.npc.json`);
  }

  /** Whoever is shown now, on the way to a file. What is changed afterwards does not reach it. */
  public exportSession(builder: NpcBuilder): ExportSession {
    return new ExportSession({ recipe: shownRecipe(this.project()), name: this.name() }, {
      builder,
      model: (recipe, options) => exportNpcGlb(this.renderer, recipe, { ...options, finish: finishInWorker }),
      pack: packInWorker,
      download: (bytes, name) => downloadBlob(new Blob([bytes], { type: 'model/gltf-binary' }), name)
    });
  }

  /** The project in a file: a whole one, or the recipe of a person or a creature. */
  public async open(file: File): Promise<Project> {
    const text = await readFileAsText(file);
    const { format } = JSON.parse(text) as { format?: unknown };
    if (format === undefined) return normalizeProject(JSON.parse(text));
    const recipe = parseBeing(text);
    const project: Project = { ...this.project(), mode: 'person' };
    return isCreatureRecipe(recipe) ? { ...project, subject: 'creature', creature: recipe } : { ...project, subject: 'person', recipe };
  }
}
