import { materialPreview } from './materialPreview';
import * as THREE from 'three/webgpu';
import type { Plaza } from '../app/Project';
import { LAB } from '../config/labConfig';
import { QUALITY } from '../config/qualityConfig';
import { CULTURES, isCreature, normalizeCreatureRecipe, normalizeNpcRecipe, resolveBeing, resolveNpc, type BeingRecipe, type CreatureClip, type NpcClip, type NpcDna, type NpcMesh } from '../library/index';
import { livestock, townsfolk } from '../library/presets';
import { CreatureObject, NpcCrowd, NpcObject, type BeingObject, type CrowdPerson, type NpcBuilder } from '../library/three/index';
import { Closeups } from './Closeups';
import type { LabStage } from './LabStage';
import { gazeAt } from './PersonScene';
import { createPlazaProps, type Obstacle, type PlazaProps } from './plazaProps';
import { Strollers } from './Strollers';

/** Other colours for every body, so that forty people are not fourteen. */
const DRESSES = 3;
/** Different bodies among the animals. */
const MOST_BREEDS = 5;

interface Town {
  readonly heights: readonly number[];
  readonly crowd: NpcCrowd;
  readonly strollers: Strollers;
  readonly props: PlazaProps;
  /** People first, then animals: the looks of the crowd. */
  readonly recipes: readonly BeingRecipe[];
  readonly palettes: readonly NpcDna[];
  readonly close: Closeups<NpcObject | CreatureObject>;
}

/** A square full of people. */
export class PlazaScene {
  /** Whoever walks among them, for others to step aside. */
  public walker: { x: number; z: number } | null = null;
  private town: Town | null = null;
  private flat = 45;
  private visible = false;
  private order = 0;

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    stage.tasks.add((seconds) => this.step(seconds));
  }

  public get obstacles(): readonly Obstacle[] {
    return this.town?.props.obstacles ?? [];
  }

  public get summary(): string {
    if (!this.town) return '';
    const { crowd, close } = this.town;
    const { middle, far, flat } = crowd.drawn;
    return `${crowd.people.length} on the square · ${close.count} close, ${middle} middle, ${far} far, ${flat} as pictures`;
  }

  /** False when a newer order overtook this one. */
  public async show({ culture, people, animals, looks: bodies, seed }: Plaza, progress: (done: number, all: number) => void, revision: 1 | 2 | 3 | 4 = 1): Promise<boolean> {
    const order = (this.order += 1);
    const name = `${culture}-${seed}`;
    const folk = townsfolk(name, culture, bodies).map(recipe => normalizeNpcRecipe({ ...recipe, revision }));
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
    const crowd = new NpcCrowd(looks, { ...materialPreview(this.stage), copies: Math.max(24, Math.ceil((people / folk.length) * 3), animals), palettes, flat: this.flat });
    const dnas = looks.flatMap(({ dna }) => isCreature(dna) ? [] : [dna]);
    const props = createPlazaProps(name, LAB.plaza.radius, CULTURES[culture].dyes, dnas);
    const strollers = new Strollers(crowd, dnas, (look, draw) => {
      const dress = Math.floor(draw * (DRESSES + 1));
      return dress === 0 ? 0 : 1 + look * DRESSES + dress - 1;
    }, props.obstacles, props.posts, { people, animals: recipes.length > folk.length ? animals : 0, breeds: recipes.length - folk.length, radius: LAB.plaza.radius, stand: LAB.plaza.stand, work: LAB.plaza.work, seed: name });
    const close = new Closeups<NpcObject | CreatureObject>({
      ...QUALITY.close,
      build: async ({ look }) => (await this.builder.mesh(recipes[look]!, 'near')).mesh,
      stage: (person, mesh) => this.bringClose(recipes, palettes, person, mesh)
    });
    this.town = { heights: dnas.map(dna => dna.body.height), crowd, strollers, props, recipes, palettes, close };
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
    if (!this.town) return;
    this.town.crowd.visible = this.town.props.mesh.visible = visible;
    for (const [, npc] of this.town.close.bodies()) npc.visible = visible;
  }

  public box(): THREE.Box3 {
    const r = LAB.plaza.radius * 0.5;
    return new THREE.Box3(new THREE.Vector3(-r, 0, -r), new THREE.Vector3(r, 2.4, r));
  }

  private step(seconds: number): boolean {
    if (!this.visible || !this.town) return false;
    const { crowd, strollers, close } = this.town;
    strollers.step(seconds, this.walker);
    const { x, y, z } = this.stage.camera.position;
    close.update(seconds, crowd.people, (person) => Math.hypot(person.x - x, y - 1.2, person.z - z));
    // The crowd keeps time for everybody, those it does not draw as well.
    crowd.update(seconds, this.stage.camera);
    for (const [person, npc] of close.bodies()) {
      npc.position.set(person.x, person.y, person.z);
      npc.rotation.y = person.yaw;
      const eye = this.walker ? new THREE.Vector3(this.walker.x, 1.6, this.walker.z) : this.stage.camera.position;
      const near = eye.distanceTo(npc.position) < 3.4;
      const partner = npc instanceof NpcObject && npc.dna.appearance ? strollers.partner.get(person) : undefined;
      const target = partner && (!near || partner.doing === 'talk' || person.doing !== 'idle') ? new THREE.Vector3(partner.x,partner.y + 0.93*(this.town.heights[partner.look] ?? 1.7),partner.z) : near ? eye : null;
      const gaze = target && person.doing !== 'eat' ? gazeAt(npc,npc.dna.body.height,target) : undefined;
      if (npc instanceof CreatureObject) npc.play({ clip: person.doing as CreatureClip, speed: person.speed, phase: person.phase, gaze });
      else npc.play({ clip: person.doing as NpcClip, speed: person.speed, phase: person.phase, gaze });
      npc.update(seconds);
    }
    return true;
  }

  /** A body with a face, in the middle of what the person is doing. */
  private bringClose(recipes: readonly BeingRecipe[], palettes: readonly NpcDna[], person: CrowdPerson, mesh: NpcMesh): NpcObject | CreatureObject {
    const dna = resolveBeing(recipes[person.look]!);
    const dress = palettes[person.palette - recipes.length];
    const { clip, phase, speed, from } = person.moment;
    const npc = isCreature(dna) ? new CreatureObject(dna, mesh) : new NpcObject(dress ? { ...dna, palette: dress.palette, cloth: dress.cloth, skin: dress.skin } : dna, mesh, materialPreview(this.stage));
    npc.visible = this.visible;
    npc.position.set(person.x, person.y, person.z);
    npc.rotation.y = person.yaw;
    (npc as BeingObject).resume({ clip, phase, speed }, from);
    this.stage.scene.add(npc);
    return npc;
  }

  private clear(): void {
    this.town?.close.clear();
    this.town?.crowd.dispose();
    this.town?.props.dispose();
    this.town = null;
  }
}
