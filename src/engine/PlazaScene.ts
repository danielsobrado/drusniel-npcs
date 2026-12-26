import * as THREE from 'three/webgpu';
import type { Plaza } from '../app/Project';
import { LAB } from '../config/labConfig';
import { CULTURES, isCreature, normalizeCreatureRecipe, normalizeNpcRecipe, resolveBeing, resolveNpc, type BeingRecipe, type CreatureClip, type NpcClip, type NpcDna, type NpcMesh } from '../library/index';
import { livestock, townsfolk } from '../library/presets';
import { CreatureObject, NpcCrowd, NpcObject, type CrowdPerson, type NpcBuilder } from '../library/three/index';
import type { LabStage } from './LabStage';
import { gazeAt } from './PersonScene';
import { createPlazaProps, type Obstacle, type PlazaProps } from './plazaProps';
import { Strollers } from './Strollers';

/** People so near get faces, fingers and a skeleton of their own. */
const CLOSE = 5.2;
const MOST_CLOSE = 6;
/** Other colours for every body, so that forty people are not fourteen. */
const DRESSES = 3;
/** Different bodies among the animals. */
const MOST_BREEDS = 5;

interface Town {
  readonly crowd: NpcCrowd;
  readonly strollers: Strollers;
  readonly props: PlazaProps;
  /** People first, then animals: the looks of the crowd. */
  readonly recipes: readonly BeingRecipe[];
  readonly palettes: readonly NpcDna[];
}

interface Closeup {
  readonly person: CrowdPerson;
  npc: NpcObject | CreatureObject | null;
  gone: boolean;
}

/** A square full of people. */
export class PlazaScene {
  /** Whoever walks among them, for others to step aside. */
  public walker: { x: number; z: number } | null = null;
  private town: Town | null = null;
  private flat = 45;
  private visible = false;
  private order = 0;
  private readonly close = new Map<CrowdPerson, Closeup>();
  private readonly meshes = new Map<number, Promise<NpcMesh>>();

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  public get obstacles(): readonly Obstacle[] {
    return this.town?.props.obstacles ?? [];
  }

  public get summary(): string {
    if (!this.town) return '';
    const { middle, far, flat } = this.town.crowd.drawn;
    return `${this.town.crowd.people.length} on the square · ${[...this.close.values()].filter(({ npc }) => npc).length} close, ${middle} middle, ${far} far, ${flat} as pictures`;
  }

  /** False when a newer order overtook this one. */
  public async show({ culture, people, animals, looks: bodies, seed }: Plaza, progress: (done: number, all: number) => void): Promise<boolean> {
    const order = (this.order += 1);
    const name = `${culture}-${seed}`;
    const folk = townsfolk(name, culture, bodies).map(normalizeNpcRecipe);
    const recipes: BeingRecipe[] = [...folk, ...livestock(name, culture, Math.min(MOST_BREEDS, animals)).map(normalizeCreatureRecipe)];
    let done = 0;
    const looks = await Promise.all(recipes.map(async (recipe) => {
      const look = await this.builder.look(recipe);
      if (order === this.order) progress(done += 1, recipes.length);
      return look;
    }));
    if (order !== this.order) return false;
    this.clear();
    const palettes = folk.flatMap((recipe) => Array.from({ length: DRESSES }, (_, i) => resolveNpc({ ...recipe, npcId: `${recipe.npcId}-dress-${i}`, overrides: {} })));
    const crowd = new NpcCrowd(looks, { copies: Math.max(24, Math.ceil((people / folk.length) * 3), animals), palettes, flat: this.flat });
    const props = createPlazaProps(name, LAB.plaza.radius, CULTURES[culture].dyes);
    const strollers = new Strollers(crowd, looks.flatMap(({ dna }) => (isCreature(dna) ? [] : [dna])), (look, draw) => {
      const dress = Math.floor(draw * (DRESSES + 1));
      return dress === 0 ? 0 : 1 + look * DRESSES + dress - 1;
    }, props.obstacles, props.posts, { people, animals: recipes.length > folk.length ? animals : 0, breeds: recipes.length - folk.length, radius: LAB.plaza.radius, stand: LAB.plaza.stand, work: LAB.plaza.work, seed: name });
    this.town = { crowd, strollers, props, recipes, palettes };
    this.stage.scene.add(crowd, props.mesh);
    this.setVisible(this.visible);
    this.stage.invalidate();
    await crowd.paint(this.stage.renderer);
    this.stage.invalidate();
    return order === this.order;
  }

  /** Metres to where people become pictures. */
  public setFlat(metres: number): void {
    this.flat = metres;
    if (this.town) this.town.crowd.flat = metres;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (this.town) this.town.crowd.visible = this.town.props.mesh.visible = visible;
    for (const { npc } of this.close.values()) if (npc) npc.visible = visible;
  }

  public box(): THREE.Box3 {
    const r = LAB.plaza.radius * 0.5;
    return new THREE.Box3(new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, 2.4, r));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.town) return false;
    const { crowd, strollers } = this.town;
    strollers.step(seconds, this.walker);
    this.chooseClose();
    for (const { person, npc } of this.close.values()) {
      if (!npc) continue;
      npc.position.set(person.x, person.y, person.z);
      npc.rotation.y = person.yaw;
      const eye = this.walker ? new THREE.Vector3(this.walker.x, 1.6, this.walker.z) : this.stage.camera.position;
      const near = eye.distanceTo(npc.position) < 3.4;
      const gaze = near && person.doing !== 'eat' ? gazeAt(npc, npc.dna.body.height, eye) : undefined;
      if (npc instanceof CreatureObject) npc.play({ clip: person.doing as CreatureClip, speed: person.speed, gaze });
      else npc.play({ clip: person.doing as NpcClip, speed: person.speed, gaze });
      npc.update(seconds);
    }
    crowd.update(seconds, this.stage.camera);
    return true;
  }

  /** Gives the nearest a body with a face, and takes it back when they leave. */
  private chooseClose(): void {
    const { town } = this;
    if (!town) return;
    const { x, y, z } = this.stage.camera.position;
    const away = (person: CrowdPerson): number => Math.hypot(person.x - x, y - 1.2, person.z - z);
    for (const [person, entry] of this.close) {
      if (away(person) < CLOSE * 1.25) continue;
      entry.gone = true;
      entry.npc?.dispose();
      person.hidden = false;
      this.close.delete(person);
    }
    if (this.close.size >= MOST_CLOSE) return;
    const next = town.crowd.people.filter((person) => !this.close.has(person) && away(person) < CLOSE).sort((a, b) => away(a) - away(b)).slice(0, MOST_CLOSE - this.close.size);
    for (const person of next) void this.bringClose(town, person);
  }

  private async bringClose(town: Town, person: CrowdPerson): Promise<void> {
    const entry: Closeup = { person, npc: null, gone: false };
    this.close.set(person, entry);
    const recipe = town.recipes[person.look]!;
    let mesh = this.meshes.get(person.look);
    if (!mesh) this.meshes.set(person.look, mesh = this.builder.mesh(recipe, 'near').then((built) => built.mesh));
    const built = await mesh.catch(() => null);
    if (!built || entry.gone || town !== this.town) return;
    const dna = resolveBeing(recipe);
    const dress = town.palettes[person.palette - town.recipes.length];
    const npc = isCreature(dna) ? new CreatureObject(dna, built) : new NpcObject(dress ? { ...dna, palette: dress.palette, cloth: dress.cloth, skin: dress.skin } : dna, built);
    npc.visible = this.visible;
    npc.position.set(person.x, person.y, person.z);
    npc.rotation.y = person.yaw;
    entry.npc = npc;
    this.stage.scene.add(npc);
    person.hidden = true;
  }

  private clear(): void {
    for (const entry of this.close.values()) {
      entry.gone = true;
      entry.npc?.dispose();
    }
    this.close.clear();
    this.meshes.clear();
    this.town?.crowd.dispose();
    this.town?.props.dispose();
    this.town = null;
  }
}
