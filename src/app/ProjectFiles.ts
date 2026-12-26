import type * as THREE from 'three/webgpu';
import { parseNpcRecipe, serializeNpcRecipe } from '../library/index';
import { exportNpcGlb } from '../library/three/index';
import type { ExportChoice } from '../ui/ExportDialog';
import { downloadBlob, downloadJson, readFileAsText } from '../utils/download';
import { normalizeProject, presetLabel, type Project } from './Project';
import { createShareLink } from './ShareLink';

/** Everything that leaves the Lab as a file or a link, and comes back. */
export class ProjectFiles {
  public constructor(private readonly renderer: THREE.WebGPURenderer, private readonly project: () => Project) {}

  public name(): string {
    const { mode, plaza, recipe } = this.project();
    if (mode === 'plaza') return `${plaza.culture}-plaza-${plaza.seed}`;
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
    downloadBlob(new Blob([serializeNpcRecipe(this.project().recipe)], { type: 'application/json' }), `${this.name()}.npc.json`);
  }

  public async saveModel(choice: ExportChoice): Promise<void> {
    const glb = await exportNpcGlb(this.renderer, this.project().recipe, choice);
    downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), `${this.name()}-${choice.level}.glb`);
  }

  /** The project in a file: a whole one, or the recipe of a person. */
  public async open(file: File): Promise<Project> {
    const text = await readFileAsText(file);
    const { format } = JSON.parse(text) as { format?: unknown };
    return format === undefined ? normalizeProject(JSON.parse(text)) : { ...this.project(), mode: 'person', recipe: parseNpcRecipe(text) };
  }
}
