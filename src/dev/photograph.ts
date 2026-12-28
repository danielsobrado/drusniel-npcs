import type { CameraView } from '../engine/view';
import { reviewMaterial, type ReviewPass } from './review';
import type { App } from '../app/App';
import { normalizeProject, presetLabel, shownRecipe, startProject, withKind, withMode, withPreset, type Project } from '../app/Project';
import { packInWorker } from '../app/pack/packInWorker';
import type { Packing } from '../app/pack/packModel';
import { createShareLink } from '../app/ShareLink';
import { exportNpcGlb } from '../library/three/index';
import { CREATURE_KINDS, RACES, normalizeCreatureRecipe, normalizeNpcRecipe, type CreatureKind, type NpcLevel } from '../library/index';
import { NPC_PRESETS } from '../library/presets';
import type { ChoiceControl, Control } from '../ui/controls';
import { controlGroups } from '../ui/parameters';

export { readModel } from './readModel';

/** Who to picture. Everything not named stays as the Lab starts. */
export interface Subject {
  readonly label?: string;
  /** A trade of the library. */
  readonly preset?: string;
  /** An animal or a monster instead of a person: a kind of the library. */
  readonly creature?: string;
  readonly npcId?: string;
  /** Controls of the Lab by their id, such as `race`, `face-nose` or `clip`. */
  readonly set?: Readonly<Record<string, string | number | boolean>>;
  /** A whole project, as the Lab saves it. */
  readonly project?: unknown;
}

export type Side = 'front' | 'threeQuarter' | 'side' | 'back' | 'face' | 'faceSide' | 'hands' | 'feet' | 'wide' | 'street';

export interface Shot {
  readonly subjects: readonly Subject[];
  readonly views: readonly Side[];
  readonly width: number;
  readonly height: number;
  readonly columns?: number;
  readonly pass?: ReviewPass;
  readonly lock?: boolean;
  readonly cameras?: Partial<Record<Side, CameraView>>;
}

export interface Picture {
  readonly image: string;
  readonly notes: readonly string[];
  readonly manifest: readonly unknown[];
}

const ANGLES: Readonly<Record<Side, readonly [bearing: number, lift: number]>> = {
  front: [0, 0.04], threeQuarter: [0.6, 0.08], side: [Math.PI / 2, 0.04], back: [Math.PI, 0.06], face: [0.3, 0.02], faceSide: [Math.PI / 2, 0], hands: [0.5, 0.05], feet: [0.6, 0.3], wide: [0.5, 0.3], street: [0.3, 0.06]
};

const controlsOf = (project: Project): Map<string, Control> => new Map(controlGroups(project).flatMap(({ controls }) => controls.map((control) => [control.id, control] as const)));

function allowed(control: Control): string {
  if (control.type === 'range' || control.type === 'number') return `${control.range.min} to ${control.range.max}`;
  if (control.type === 'toggle') return 'true or false';
  if (control.type === 'color') return '#rrggbb';
  return (control as ChoiceControl).options.map(({ id }) => id).join(', ');
}

function apply(project: Project, id: string, value: string | number | boolean): Project {
  if (id === 'mode') {
    if (value !== 'person' && value !== 'lineup' && value !== 'plaza') throw new Error('mode is person, lineup or plaza.');
    return withMode(project, value);
  }
  const control = controlsOf(project).get(id);
  if (!control) throw new Error(`There is no parameter "${id}" here. npc_parameters lists them.`);
  const wrong = new Error(`"${String(value)}" does not fit ${id}: ${allowed(control)}.`);
  switch (control.type) {
    case 'range': case 'number':
      if (typeof value !== 'number' || value < control.range.min || value > control.range.max) throw wrong;
      return control.write(project, value);
    case 'toggle':
      if (typeof value !== 'boolean') throw wrong;
      return control.write(project, value);
    case 'color':
      if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/iu.test(value)) throw wrong;
      return control.write(project, value.toLowerCase());
    default:
      if (!(control as ChoiceControl).options.some((option) => option.id === value)) throw wrong;
      return (control as ChoiceControl).write(project, String(value));
  }
}

/** What decides which other controls exist goes first, in this order. */
const FIRST = ['detailed', 'anatomy', 'mode', 'kind', 'culture', 'profession', 'race', 'age', 'sex', 'salt'];

export function projectOf({ preset, creature, npcId, set = {}, project: given }: Subject): Project {
  let project = given === undefined ? startProject() : normalizeProject(given);
  if (npcId) project = { ...project, recipe: normalizeNpcRecipe({ ...project.recipe, npcId }), creature: normalizeCreatureRecipe({ ...project.creature, creatureId: npcId }) };
  if (preset) {
    if (!NPC_PRESETS.some(({ id }) => id === preset)) throw new Error(`There is no preset "${preset}": ${NPC_PRESETS.map(({ id }) => id).join(', ')}.`);
    project = withPreset(project, preset);
  }
  if (creature) {
    if (!(CREATURE_KINDS as readonly string[]).includes(creature)) throw new Error(`There is no creature "${creature}": ${CREATURE_KINDS.join(', ')}.`);
    project = withKind(project, creature as CreatureKind);
  }
  const rank = (id: string): number => (FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length);
  return Object.entries(set).sort(([a], [b]) => rank(a) - rank(b)).reduce((all, [id, value]) => apply(all, id, value), project);
}

/** Every parameter with what it may be and what it is. */
export function parameters(subject: Subject): { id: string; label: string; tab: string; allowed: string; value: unknown }[] {
  const project = projectOf(subject);
  return [{ id: 'mode', label: 'What is on stage', tab: 'scene', allowed: 'person, lineup, plaza', value: project.mode },
    ...controlGroups(project).flatMap(({ tab, controls }) => controls.map((control) => ({ id: control.id, label: control.label, tab, allowed: allowed(control), value: control.read(project) })))];
}

export const creatures = (): readonly string[] => CREATURE_KINDS;
export const presets = (): typeof NPC_PRESETS => NPC_PRESETS;
export const shareLink = (subject: Subject): Promise<string> => createShareLink(window.location.href, projectOf(subject));

const rest = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function stageOf(app: App, project: Project): Promise<void> {
  app.tools.store.update(project);
  await rest(60);
  const until = performance.now() + 60_000;
  while (!app.idle) {
    if (performance.now() > until) throw new Error('The Lab did not finish building in a minute.');
    await rest(20);
  }
  // A crowd takes a moment to spread out, a person to settle into what they do.
  await rest(project.mode === 'plaza' ? 1500 : project.playing.still ? 30 : 500);
}

function viewOf(app: App, side: Side): ReturnType<App['tools']['view']> {
  const { stage, person, creature, store } = app.tools;
  const [bearing, lift] = ANGLES[side];
  if (store.project.mode === 'person' && person.npc && (side === 'hands' || side === 'feet')) {
    const { height } = person.npc.dna.body;
    const box = person.box();
    [box.min.y, box.max.y] = side === 'feet' ? [0, height * 0.3] : [height * 0.38, height * 0.66];
    return stage.viewOf(box, bearing, lift);
  }
  if (side === 'feet' && creature.creature && store.project.subject === 'creature' && store.project.mode === 'person') {
    const box = creature.boxOf('whole');
    box.max.y = creature.creature.dna.body.height * 0.4;
    return stage.viewOf(box, bearing, lift);
  }
  return app.tools.view(side === 'face' || side === 'faceSide', bearing, lift);
}

const LABEL = 26;

/** Pictures subjects from several sides, on one sheet. */
export async function photograph(app: App, { subjects, views, width, height, columns, lock, cameras, pass = 'shaded' }: Shot): Promise<Picture> {
  const { stage, variations } = app.tools;
  // Nobody looks at them here, and they would be built for every picture.
  if (variations.open) {
    variations.toggle();
    // The stage takes the room they leave.
    await rest(260);
  }
  const tiles: { readonly bitmap: ImageBitmap; readonly label: string }[] = [];
  const notes: string[] = [];
  const manifest: unknown[] = [];
  const clocks = new Map<string,number>();
  const shared: Partial<Record<Side, CameraView>> = { ...cameras };
  for (const [i, subject] of subjects.entries()) {
    const initial = projectOf(subject);
    const project = lock ? { ...initial, playing: { ...initial.playing, still:true, watch:false } } : initial;
    await stageOf(app, project);
    const name = subject.label ?? subject.creature ?? subject.preset ?? `${i + 1}`;
    const npc = app.tools.person.npc;
    if (pass !== 'shaded' && (!npc || project.mode !== 'person' || project.subject !== 'person')) throw new Error('Review passes require a single person.');
    const restore = npc ? reviewMaterial(npc.mesh,pass) : () => {};
    try {
      for (const side of views) {
        const image = await stage.portrait(() => {
          const still = project.mode === 'person' && project.subject === 'person' && project.playing.still && npc;
          const { clip,moment } = project.playing;
          const key = clip + '/' + moment;
          const time = still ? clocks.get(key) ?? moment*still.motion.seconds(clip) : undefined;
          if (lock && still && time !== undefined && project.check.stress === 'none') {
            clocks.set(key,time);
            still.hold(clip,moment,time);
          }
          const camera = shared[side] ?? viewOf(app,side);
          if (lock) shared[side] = camera;
          manifest.push({ name, project, pass, side, camera, width, height, pixelRatio:2,
            pose: project.check.stress !== 'none' ? { stress:project.check.stress } : still && time !== undefined ? { time, phase:project.playing.moment,
              weights:Object.fromEntries(still.expressionWeights), closure:still.motion.closure(time,still.expressionWeights) } : undefined,
            fov:stage.camera.fov, exposure:stage.renderer.toneMappingExposure,
            backend:'isWebGPUBackend' in stage.renderer.backend ? 'WebGPU' : 'WebGL', browser:navigator.userAgent });
          return camera;
        }, width, height, 'image/png');
        tiles.push({ bitmap:await createImageBitmap(image), label:`${name} · ${side}` });
      }
    } finally { restore(); }
    const { recipe } = project;
    const beast = project.subject === 'creature';
    const { mesh } = beast ? app.tools.creature : app.tools.person;
    if (beast && project.mode !== 'plaza') notes.push(`${name}: ${presetLabel(project)}, creatureId ${project.creature.creatureId}, variation ${project.creature.seedSalt}${project.mode === 'person' && mesh ? `, ${mesh.index.length / 3} triangles` : ''}`);
    else notes.push(project.mode === 'plaza' ? `${name}: ${app.tools.plaza.summary}` : `${name}: ${RACES[recipe.race].label}, ${recipe.context.profession}, ${Math.round(recipe.ageYears)} years, npcId ${recipe.npcId}, variation ${recipe.seedSalt}${project.mode === 'person' && mesh ? `, ${mesh.index.length / 3} triangles` : ''}`);
  }
  const across = columns ?? (views.length > 1 ? views.length : Math.min(tiles.length, 4));
  const canvas = document.createElement('canvas');
  canvas.width = across * width;
  canvas.height = Math.ceil(tiles.length / across) * (height + LABEL);
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  pen.fillStyle = '#1c1e21';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.font = '14px system-ui, sans-serif';
  tiles.forEach(({ bitmap, label }, i) => {
    const [x, y] = [(i % across) * width, Math.floor(i / across) * (height + LABEL)];
    pen.drawImage(bitmap, x, y + LABEL);
    pen.fillStyle = '#e8eaed';
    pen.fillText(label, x + 8, y + 18, width - 16);
    bitmap.close();
  });
  return { image: canvas.toDataURL('image/jpeg', 0.9).split(',')[1] as string, notes, manifest };
}

/** Two sheets of the same shot, the older one on top. */
export async function stack(before: string, after: string): Promise<string> {
  const sheets = await Promise.all([before, after].map(async (image) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${image}`)).blob())));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...sheets.map(({ width }) => width));
  canvas.height = sheets.reduce((sum, { height }) => sum + height + LABEL, 0);
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  pen.fillStyle = '#0c0d0f';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.font = 'bold 15px system-ui, sans-serif';
  let y = 0;
  sheets.forEach((sheet, i) => {
    pen.fillStyle = i === 0 ? '#e0b070' : '#8fc1d4';
    pen.fillText(i === 0 ? 'Before' : 'After', 8, y + 18);
    pen.drawImage(sheet, 0, y + LABEL);
    y += sheet.height + LABEL;
    sheet.close();
  });
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1] as string;
}

/** The person as a GLB, in base64. */
export async function model(app: App, subject: Subject, level: NpcLevel, textureSize: number, packing: Packing = 'none', webp = false): Promise<string> {
  const bytes = await packInWorker(await exportNpcGlb(app.tools.stage.renderer, shownRecipe(projectOf(subject)), { level, textureSize }), packing, webp, () => undefined);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
