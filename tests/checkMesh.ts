import { expect } from 'vitest';
import type { NpcMesh } from '../src/library/NpcMesh';
import type { Rig } from '../src/library/rig/Rig';
import { HUMANOID } from '../src/library/rig/bones';

const BUDGET = { near: 60000, middle: 18000, far: 5000 } as const;

/** What every mesh has to hold to. */
export function checkMesh(mesh: NpcMesh, label: string, rig: Rig = HUMANOID): void {
  const vertices = mesh.position.length / 3;
  for (const [name, list] of [['position', mesh.position], ['normal', mesh.normal], ['uv', mesh.uv], ['weight', mesh.skinWeight]] as const) {
    expect(list.every(Number.isFinite), `${label} ${name}`).toBe(true);
  }
  for (let i = 0; i < vertices; i += 1) {
    const sum = mesh.skinWeight[i * 4]! + mesh.skinWeight[i * 4 + 1]! + mesh.skinWeight[i * 4 + 2]! + mesh.skinWeight[i * 4 + 3]!;
    if (Math.abs(sum - 1) > 1e-4) throw new Error(`${label}: weights of vertex ${i} add up to ${sum}`);
  }
  expect(mesh.skinIndex.every((bone) => bone < rig.levels[mesh.level].length), label).toBe(true);
  expect(mesh.index.length / 3, `${label} triangles`).toBeLessThan(BUDGET[mesh.level]);
}
