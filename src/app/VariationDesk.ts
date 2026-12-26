import { VariationPictures } from '../engine/VariationPictures';
import type { LabStage } from '../engine/LabStage';
import { normalizeNpcRecipe, type NpcRecipe } from '../library/index';
import type { NpcBuilder } from '../library/three/index';
import type { Shell } from '../ui/Shell';
import { VariationStrip } from '../ui/VariationStrip';
import { controlGroups } from '../ui/parameters';
import { dnaOf, type Project } from './Project';
import type { ProjectStore } from './ProjectStore';
import { changedGroups, type LockId } from './traits';
import type { UiPreferences } from './UiPreferences';
import { variationsOf } from './variations';

/** After the person on stage, whose body matters more. */
const REST_MS = 220;

/** Offers six others near the person on stage, and remembers what they may not change. */
export class VariationDesk {
  private readonly strip: VariationStrip;
  private readonly pictures: VariationPictures;
  private offered: readonly NpcRecipe[] = [];
  private round = 0;
  private shown = '';
  private timer = 0;

  public constructor(stage: LabStage, builder: NpcBuilder, private readonly shell: Shell, private readonly store: ProjectStore, private readonly preferences: UiPreferences, private readonly close: () => boolean, private readonly report: (error: unknown) => void) {
    this.pictures = new VariationPictures(stage, builder);
    this.strip = new VariationStrip(shell.variations, {
      pick: (index) => this.pick(index),
      more: () => this.more(),
      strength: (strength) => {
        preferences.strength = strength;
        preferences.keep();
        this.render();
      },
      lock: (ids, locked) => {
        preferences.setLocked(ids, locked);
        this.render();
        this.onLocks?.();
      }
    });
  }

  /** Called when a lock was changed here, for others who show it. */
  public onLocks: (() => void) | null = null;

  public get open(): boolean {
    return this.preferences.variations;
  }

  public toggle(): void {
    this.preferences.variations = !this.open;
    this.preferences.keep();
    this.render();
  }

  public pick(index: number): void {
    const recipe = this.offered[index];
    if (!recipe || !this.active || this.shown !== this.key) return;
    this.round = 0;
    this.store.update({ ...this.store.project, recipe });
  }

  public more(): void {
    if (!this.active) return;
    this.round += 1;
    this.render();
  }

  /** What was set by hand is kept from now on, until it is unlocked. */
  public keep(before: Project, after: Project, shaped = false): void {
    if (before.recipe === after.recipe || before.recipe.race !== after.recipe.race || before.recipe.ageYears !== after.recipe.ageYears) return;
    const changed = [...changedGroups(dnaOf(before), dnaOf(after))];
    // Many at once were drawn by chance, unless a drag on the body did it.
    if (changed.length > 1 && !shaped) return;
    const held = changed.filter((group) => this.preferences.hold(group));
    if (held.length === 0) return;
    const labels = controlGroups(after).filter(({ id }) => (held as string[]).includes(id)).map(({ label }) => label);
    if (this.open) this.shell.toast(`${labels.join(' and ')}: locked, because you set it by hand.`);
    this.render();
    this.onLocks?.();
  }

  /** Brings the strip in step with the project. Pictures follow once the hand rests. */
  public render(): void {
    const { shell, strip, preferences } = this;
    shell.setVariations(this.open);
    strip.setLocks((id) => preferences.isLocked(id));
    strip.setStrength(preferences.strength);
    window.clearTimeout(this.timer);
    if (!this.active || this.key === this.shown) return;
    this.pictures.cancel();
    this.timer = window.setTimeout(() => void this.draw().catch(this.report), REST_MS);
  }

  private get active(): boolean {
    return this.open && this.store.project.mode === 'person' && this.shell.showsVariations;
  }

  private get key(): string {
    const { preferences, store, round } = this;
    return JSON.stringify([store.project.recipe, this.locks, preferences.strength, round, this.close()]);
  }

  private get locks(): LockId[] {
    return ['race', 'age', ...new Set(controlGroups(this.store.project).map(({ id }) => id))].filter((id) => this.preferences.isLocked(id)) as LockId[];
  }

  private async draw(): Promise<void> {
    if (!this.active || this.store.dragging) return;
    const { key, close } = this;
    this.shown = key;
    const { recipe } = this.store.project;
    this.offered = variationsOf(normalizeNpcRecipe(recipe), (id) => this.preferences.isLocked(id), this.preferences.strength, this.round);
    this.strip.expect(this.offered.length);
    await this.pictures.draw(this.offered, close(), this.strip.pictureSize, (index, picture) => this.strip.put(index, picture));
  }
}
