import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SceneLook } from '../app/Project';
import { LAB } from '../config/labConfig';
import { CameraRig } from './CameraRig';
import { FrameGovernor } from './FrameGovernor';
import { Ground } from './Ground';
import { Sky } from './Sky';
import type { CameraView, StageStats, ViewInsets } from './view';

/** Height of full frame, which lenses are named for, in millimetres. */
const FRAME = 24;
const viewOfLens = (mm: number): number => THREE.MathUtils.radToDeg(2 * Math.atan(FRAME / 2 / mm));
const FIRST_LENS = 50;
/** Frames drawn after the last change, for textures and pipelines that arrive late. */
const SETTLE_FRAMES = 24;
const STATS_EVERY_MS = 500;
const TURN_SPEED = 0.9;
const COARSE = window.matchMedia('(pointer: coarse)').matches;

const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture came out empty.'))), type, quality));

/** Called before every frame; true keeps the frames coming. */
export type FrameTask = (seconds: number) => boolean;

/** The renderer, the land and the light. What stands on it is somebody else's concern. */
export class LabStage {
  public readonly scene = new THREE.Scene();
  public readonly camera = new THREE.PerspectiveCamera(viewOfLens(FIRST_LENS), 1, 0.05, 900);
  public readonly controls: OrbitControls;
  public readonly rig: CameraRig;
  public readonly ground: Ground;
  public readonly tasks = new Set<FrameTask>();

  private readonly sky: Sky;
  private readonly sun = new THREE.DirectionalLight('#ffffff', 3);
  private readonly sunFrom = new THREE.Vector3(0, 1, 0);
  private readonly governor = new FrameGovernor({ slowMs: 27, smoothMs: 15, pauseMs: 220, samples: 24, step: 0.84, smallest: 0.5, retryMs: 6000 });
  private readonly pixelRatio = Math.min(window.devicePixelRatio, COARSE ? 1.75 : 2);
  private lens = viewOfLens(FIRST_LENS);
  private insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private drawn = 0;
  private shadowFrames = SETTLE_FRAMES;
  private scale = 0;
  private wanted = SETTLE_FRAMES;
  private last = 0;
  private statsAt = 0;
  private frames = 0;
  private size = { width: 0, height: 0 };
  private reach = 0;
  private shownLook: SceneLook | null = null;
  private reachAt = new THREE.Vector3();
  private onStats: ((stats: StageStats) => void) | null = null;

  private constructor(private readonly host: HTMLElement, public readonly renderer: THREE.WebGPURenderer) {
    const canvas = renderer.domElement;
    canvas.className = 'lab-canvas';
    host.prepend(canvas);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.ground = new Ground();
    this.sky = new Sky(this.scene);
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.mapSize.setScalar(COARSE ? 1536 : 3072);
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.012;
    this.scene.add(this.sun, this.sun.target, this.ground.mesh);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 90;
    this.controls.autoRotateSpeed = TURN_SPEED;
    this.controls.addEventListener('change', () => this.look());
    this.rig = new CameraRig(this.camera, this.controls, () => this.look());
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    renderer.setAnimationLoop((time: number) => this.frame(time));
  }

  /** Throws when the browser can draw neither with WebGPU nor with WebGL 2. */
  public static async open(host: HTMLElement): Promise<LabStage> {
    const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(window.location.search).has('webgl') });
    await renderer.init();
    return new LabStage(host, renderer);
  }

  public get turntable(): boolean {
    return this.controls.autoRotate;
  }

  public set turntable(on: boolean) {
    this.controls.autoRotate = on;
    this.invalidate();
  }

  /** Ask for new frames after anything visible changed. */
  public invalidate(): void {
    this.wanted = SETTLE_FRAMES;
    this.shadowFrames = SETTLE_FRAMES;
  }

  /** Ask for new frames after only the camera moved: the shadows stay as they are. */
  public look(): void {
    // Close by, the same turn of the hand should turn less.
    this.controls.rotateSpeed = THREE.MathUtils.clamp(this.controls.getDistance() * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.1, 0.45, 1);
    this.wanted = Math.max(this.wanted, SETTLE_FRAMES);
  }

  public onStatsChange(callback: (stats: StageStats) => void): void {
    this.onStats = callback;
  }

  public setLook(look: SceneLook): void {
    const time = LAB.times[look.time];
    const height = THREE.MathUtils.degToRad(look.sun);
    const turn = THREE.MathUtils.degToRad(look.turn);
    this.sunFrom.set(Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height));
    this.sun.color.set(time.sunColor);
    this.sun.intensity = time.sunPower * look.power;
    if (look.lens !== this.shownLook?.lens) {
      const onFoot = this.camera.fov !== this.lens;
      this.lens = viewOfLens(look.lens);
      if (!onFoot) this.fieldOfView = null;
    }
    this.shownLook = look;
    this.sky.set(look.time, this.sunFrom, look.fog, this.reach || 16);
    this.renderer.toneMappingExposure = time.exposure * look.exposure;
    this.ground.setLook(look.ground);
    this.aimShadow();
  }

  /** How much is seen at once, in degrees from top to bottom: more on foot than from afar. */
  public set fieldOfView(degrees: number | null) {
    this.camera.fov = degrees ?? this.lens;
    this.camera.updateProjectionMatrix();
    this.look();
  }

  /** Shadows are sharpest when they cover no more than the scene. */
  public coverWithShadow(centre: THREE.Vector3, radius: number): void {
    this.reach = radius;
    this.reachAt.copy(centre);
    if (this.shownLook) this.sky.set(this.shownLook.time, this.sunFrom, this.shownLook.fog, radius);
    this.aimShadow();
  }

  public setInsets(insets: ViewInsets): void {
    this.insets = insets;
    this.offsetView();
  }

  /** Where to stand to see a box whole, from a bearing, in what the panels leave free. */
  public viewOf(box: THREE.Box3, bearing = 0.42, lift = 0.06): { position: [number, number, number]; target: [number, number, number] } {
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const free = this.free();
    const tall = Math.tan(THREE.MathUtils.degToRad(this.lens) / 2);
    const across = Math.hypot(size.x * Math.cos(bearing), size.z * Math.sin(bearing)) / 2;
    const deep = Math.hypot(size.x * Math.sin(bearing), size.z * Math.cos(bearing)) / 2;
    const distance = Math.max(
      (size.y / 2 / tall) * (this.size.height / free.height),
      (across / tall) * (this.size.height / free.width)
    ) * 1.14 + deep;
    const target: [number, number, number] = [centre.x, centre.y, centre.z];
    return {
      target,
      position: [
        target[0] + Math.sin(bearing) * Math.cos(lift) * distance,
        Math.max(0.15, target[1] + Math.sin(lift) * distance),
        target[2] + Math.cos(bearing) * Math.cos(lift) * distance
      ]
    };
  }

  /** Draws the stage again at once, over whatever else was drawn on its canvas. */
  public redraw(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** One frame drawn now, as a picture. */
  public async picture(type = 'image/png', quality?: number): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    return blobOf(this.renderer.domElement, type, quality);
  }

  /** A picture of any size from any place, for the library and for tools. The stage goes on as it was afterwards. */
  public async portrait(view: CameraView | ((stage: LabStage) => CameraView), width: number, height = width, type = 'image/webp', quality = 0.86): Promise<Blob> {
    const { size, insets } = this;
    const before = this.rig.view();
    this.renderer.setAnimationLoop(null);
    try {
      this.size = { width, height };
      this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
      this.camera.aspect = width / height;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      const { position, target } = typeof view === 'function' ? view(this) : view;
      this.camera.position.set(...position);
      this.camera.lookAt(...target);
      this.camera.updateMatrixWorld();
      this.renderer.setPixelRatio(2);
      this.renderer.setSize(width, height, false);
      await this.renderer.compileAsync(this.scene, this.camera);
      this.sun.shadow.needsUpdate = true;
      this.renderer.render(this.scene, this.camera);
      const small = document.createElement('canvas');
      small.width = width;
      small.height = height;
      (small.getContext('2d') as CanvasRenderingContext2D).drawImage(this.renderer.domElement, 0, 0, width, height);
      return await blobOf(small, type, quality);
    } finally {
      this.size = size;
      this.insets = insets;
      this.camera.aspect = size.width / Math.max(1, size.height);
      this.rig.set(before);
      this.setScale(this.governor.scale, true);
      this.offsetView();
      this.last = 0;
      this.renderer.setAnimationLoop((time: number) => this.frame(time));
    }
  }

  /** The canvas in pixels, and what the panels leave free of it. */
  public get window(): { readonly width: number; readonly height: number; readonly free: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } } {
    const { width, height } = this.size;
    const { top, right, bottom, left } = this.insets;
    return { width, height, free: { left, top, right: width - right, bottom: height - bottom } };
  }

  private free(): { width: number; height: number } {
    const { top, right, bottom, left } = this.insets;
    return { width: Math.max(80, this.size.width - left - right), height: Math.max(80, this.size.height - top - bottom) };
  }

  /** Shifts the picture so that its middle lies in what the panels leave free. */
  private offsetView(): void {
    const { width, height } = this.size;
    if (width === 0) return;
    const { top, right, bottom, left } = this.insets;
    this.camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
    this.invalidate();
  }

  private aimShadow(): void {
    const { shadow, target } = this.sun;
    const reach = this.reach || 3;
    target.position.copy(this.reachAt);
    this.sun.position.copy(this.sunFrom).multiplyScalar(reach * 2 + 10).add(this.reachAt);
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 + 20 });
    shadow.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.size = { width, height };
    this.camera.aspect = width / height;
    this.setScale(this.governor.scale, true);
    this.offsetView();
  }

  private setScale(scale = this.governor.scale, resized = false): void {
    if (scale === this.scale && !resized) return;
    this.scale = scale;
    this.renderer.setPixelRatio(this.pixelRatio * scale);
    this.renderer.setSize(this.size.width, this.size.height, false);
  }

  private frame(time: number): void {
    const elapsed = this.last === 0 ? 16 : time - this.last;
    this.last = time;
    let moving = this.controls.autoRotate;
    for (const task of this.tasks) moving = task(Math.min(0.1, elapsed / 1000)) || moving;
    if (this.controls.enabled) this.controls.update(Math.min(0.1, elapsed / 1000));
    if (moving) {
      this.wanted = Math.max(this.wanted, 2);
      this.shadowFrames = Math.max(this.shadowFrames, 1);
    }
    if (this.wanted <= 0) {
      this.governor.restart();
      this.statsAt = time;
      this.frames = 0;
      return;
    }
    this.wanted -= 1;
    this.governor.sample(elapsed);
    // The picture that stays on screen is always a sharp one.
    this.setScale(this.wanted === 0 ? 1 : this.governor.scale);
    if (this.shadowFrames > 0) {
      this.shadowFrames -= 1;
      this.sun.shadow.needsUpdate = true;
    }
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.drawn += 1;
    this.frames += 1;
    if (time - this.statsAt >= STATS_EVERY_MS) {
      const { drawCalls, triangles } = this.renderer.info.render;
      this.onStats?.({ fps: (this.frames * 1000) / (time - this.statsAt), drawCalls, triangles });
      this.statsAt = time;
      this.frames = 0;
    }
  }

  /** Frames drawn so far, for tools that wait for a settled picture. */
  public get framesDrawn(): number {
    return this.drawn;
  }

  public get settled(): boolean {
    return this.wanted <= 0;
  }
}
