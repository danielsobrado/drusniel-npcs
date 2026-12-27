import * as THREE from 'three/webgpu';
import type { NpcRecipe } from '../library/index';
import type { NpcBuilder, NpcObject } from '../library/three/index';
import type { LabStage } from './LabStage';

const VIEW = 24;
const BEARING = 0.42;

export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Small pictures of people who are not on stage. Drawn between two frames of the stage, on a canvas of their own,
 * so the stage neither stops nor flickers.
 */
export class VariationPictures {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(VIEW, 1, 0.05, 40);
  private readonly target = new THREE.CanvasTarget(document.createElement('canvas'));
  private warm: Promise<unknown> | null = null;
  private order = 0;
  private building = new AbortController();

  public constructor(private readonly stage: LabStage, private readonly builder: NpcBuilder) {
    this.scene.background = new THREE.Color('#3b4046');
    const key = new THREE.DirectionalLight('#fff1e0', 3.2);
    key.position.set(2.4, 3.2, 3);
    const rim = new THREE.DirectionalLight('#b9d3ff', 1.6);
    rim.position.set(-3, 2.5, -2.5);
    this.scene.add(key, rim, new THREE.HemisphereLight('#dfe8f2', '#6d6257', 2.6));
  }

  /** Forgets what is still being drawn. */
  public cancel(): void {
    this.order += 1;
    this.building.abort();
  }

  /** Hands over each picture as soon as it is there. */
  public async draw(recipes: readonly NpcRecipe[], face: boolean, { width, height }: PictureSize, done: (index: number, picture: HTMLCanvasElement) => void): Promise<void> {
    this.cancel();
    const { order } = this;
    const { signal } = (this.building = new AbortController());
    await Promise.all(recipes.map(async (recipe, index) => {
      const npc = await this.builder.build(recipe, { level: face ? 'near' : 'middle', castShadow: false, receiveShadow: false, priority: 'variation', signal }).catch((error: unknown) => {
        if (signal.aborted) return null;
        throw error;
      });
      if (!npc) return;
      try {
        if (order !== this.order) return;
        this.warm ??= this.compile(npc);
        await this.warm;
        // One to a frame: six at once would be felt.
        await new Promise(requestAnimationFrame);
        if (order !== this.order) return;
        npc.hold('idle', 0.12);
        this.aim(npc, face, width / height);
        done(index, this.shoot(npc, width, height));
      } finally {
        npc.dispose();
      }
    }));
  }

  private async compile(npc: NpcObject): Promise<void> {
    this.scene.add(npc);
    try {
      await this.stage.renderer.compileAsync(this.scene, this.camera);
    } finally {
      this.scene.remove(npc);
    }
  }

  /** Everybody from the same distance, so that tall and small people look it. Faces fill the picture. */
  private aim({ dna: { body, manner } }: NpcObject, face: boolean, aspect: number): void {
    const head = 0.144 * body.height * body.head;
    const tall = face ? head * 1.5 : 2.02;
    const middle = face ? body.height - head * 0.56 - manner.crouch * 0.17 * body.height : Math.min(0.96, body.height * 0.53);
    const distance = tall / 2 / Math.tan(THREE.MathUtils.degToRad(VIEW) / 2);
    this.camera.aspect = aspect;
    this.camera.position.set(Math.sin(BEARING) * distance, middle + distance * 0.03, Math.cos(BEARING) * distance);
    this.camera.lookAt(0, middle, 0);
    this.camera.updateProjectionMatrix();
    // Small people come a little closer.
    if (!face && body.height < 1.5) this.camera.position.lerp(new THREE.Vector3(0, middle, 0), 0.22);
  }

  private shoot(npc: NpcObject, width: number, height: number): HTMLCanvasElement {
    const { renderer } = this.stage;
    // WebGL 2 draws on one canvas only.
    if (!('isWebGPUBackend' in renderer.backend)) return this.shootOnStage(npc, width, height);
    const picture = document.createElement('canvas');
    picture.width = width;
    picture.height = height;
    const exposure = renderer.toneMappingExposure;
    const main = renderer.getCanvasTarget();
    this.scene.add(npc);
    try {
      renderer.toneMappingExposure = 1;
      renderer.setCanvasTarget(this.target);
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.render(this.scene, this.camera);
      (picture.getContext('2d') as CanvasRenderingContext2D).drawImage(this.target.domElement as HTMLCanvasElement, 0, 0);
    } finally {
      renderer.setCanvasTarget(main);
      renderer.toneMappingExposure = exposure;
      this.scene.remove(npc);
    }
    return picture;
  }

  /** Cut from the middle of the stage's own canvas, which is drawn over again before anybody sees it. */
  private shootOnStage(npc: NpcObject, width: number, height: number): HTMLCanvasElement {
    const { renderer } = this.stage;
    const { width: wide, height: tall } = renderer.domElement;
    const picture = document.createElement('canvas');
    picture.width = width;
    picture.height = height;
    const across = Math.min(wide, (tall * width) / height);
    const down = (across * height) / width;
    const exposure = renderer.toneMappingExposure;
    this.camera.aspect = wide / tall;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(VIEW) / 2) * tall) / down));
    this.camera.updateProjectionMatrix();
    this.scene.add(npc);
    try {
      renderer.toneMappingExposure = 1;
      renderer.render(this.scene, this.camera);
      (picture.getContext('2d') as CanvasRenderingContext2D).drawImage(renderer.domElement, (wide - across) / 2, (tall - down) / 2, across, down, 0, 0, width, height);
    } finally {
      renderer.toneMappingExposure = exposure;
      this.scene.remove(npc);
      this.camera.fov = VIEW;
      this.stage.redraw();
    }
    return picture;
  }
}
