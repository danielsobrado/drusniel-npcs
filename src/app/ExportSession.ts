import type { ExportNpcOptions, NpcBuilder } from '../library/three/index';
import { resolveBeing, skeletonOf, type BeingRecipe, type NpcLevel, type NpcMesh } from '../library/index';
import type { ExportChoice, LevelSize } from '../ui/ExportDialog';
import type { Packing, Progress } from './pack/packModel';

const LEVELS: readonly NpcLevel[] = ['near', 'middle', 'far'];

/** Who is exported and what the file is called, as it was when the dialog was opened. */
export interface ExportSubject {
  readonly recipe: BeingRecipe;
  readonly name: string;
}

export interface ExportSteps {
  readonly builder: Pick<NpcBuilder, 'mesh'>;
  readonly model: (recipe: BeingRecipe, options: ExportNpcOptions) => Promise<ArrayBuffer>;
  readonly pack: (glb: ArrayBuffer, packing: Packing, webp: boolean, progress: Progress, signal: AbortSignal) => Promise<Uint8Array<ArrayBuffer>>;
  readonly download: (bytes: Uint8Array<ArrayBuffer>, name: string) => void;
}

/** One opening of the export dialog. Bodies are built once, off the page's thread, and forgotten when it closes. */
export class ExportSession {
  private readonly meshes = new Map<NpcLevel, Promise<NpcMesh>>();
  private readonly closing = new AbortController();
  private running: Promise<void> | null = null;

  public constructor(private readonly subject: ExportSubject, private readonly steps: ExportSteps) {}

  /** Says how big each level is, as soon as it is known; null when it could not be built. */
  public measure(tell: (level: NpcLevel, size: LevelSize | null) => void): void {
    const { rig } = skeletonOf(resolveBeing(this.subject.recipe));
    for (const level of LEVELS) {
      this.mesh(level).then(({ index }) => this.closing.signal.aborted || tell(level, { triangles: index.length / 3, bones: rig.levels[level].length }), () => this.closing.signal.aborted || tell(level, null));
    }
  }

  private mesh(level: NpcLevel): Promise<NpcMesh> {
    let mesh = this.meshes.get(level);
    if (!mesh) {
      this.meshes.set(level, mesh = this.steps.builder.mesh(this.subject.recipe, level, { priority: 'export', signal: this.closing.signal }).then((built) => built.mesh));
      // One that failed may be asked for again.
      mesh.catch(() => this.meshes.delete(level));
    }
    return mesh;
  }

  /** Makes the file and hands it over. Asked again while it is at it, it goes on with the one it has begun. */
  public save(choice: ExportChoice, progress: Progress, cancel: AbortSignal): Promise<void> {
    this.running ??= this.make(choice, progress, AbortSignal.any([cancel, this.closing.signal])).finally(() => (this.running = null));
    return this.running;
  }

  private async make({ level, textureSize, packing, webp }: ExportChoice, progress: Progress, signal: AbortSignal): Promise<void> {
    const { recipe, name } = this.subject;
    progress('Building');
    const mesh = await this.mesh(level);
    signal.throwIfAborted();
    const glb = await this.steps.model(recipe, { level, textureSize, mesh, signal, progress });
    signal.throwIfAborted();
    const packed = await this.steps.pack(glb, packing, webp, progress, signal);
    signal.throwIfAborted();
    this.steps.download(packed, `${name}-${level}.glb`);
  }

  public close(): void {
    this.closing.abort(new DOMException('The export was closed.', 'AbortError'));
    this.meshes.clear();
  }
}
