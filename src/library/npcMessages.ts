import type { NpcMesh } from './NpcMesh';
import type { NpcLevel } from './rig/bones';

export interface NpcRequest {
  readonly buildProfile?: string;
  readonly id: number;
  readonly dialogue?: boolean;
  /** Text of `serializeNpcRecipe`. */
  readonly recipe: string;
  readonly levels: readonly NpcLevel[];
  /** Whether the movements are wanted as matrices, for a crowd. */
  readonly motion: boolean;
}

export interface NpcParts {
  readonly buildProfile?: string;
  readonly meshes: readonly NpcMesh[];
  readonly motion: Float32Array | null;
}

export type NpcReply = ({ readonly id: number } & NpcParts) | { readonly id: number; readonly error: string };

/** Buffers that change hands instead of being copied. */
export const npcTransferables = ({ meshes, motion }: NpcParts): Transferable[] => [
  ...meshes.flatMap(({ position, normal, uv, skinIndex, skinWeight, traits, index, detail, tissue }) => [...(tissue ? [tissue] : []), ...(detail ? [detail] : []), position, normal, uv, skinIndex, skinWeight, traits, index].map((list) => list.buffer as ArrayBuffer)),
  ...meshes.flatMap(mesh => Object.values(mesh.expressions ?? {}).flatMap(({ vertices, position, normal }) =>
    [vertices.buffer, position.buffer, normal.buffer] as ArrayBuffer[])),
  ...(motion ? [motion.buffer as ArrayBuffer] : [])
];
