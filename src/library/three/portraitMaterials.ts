import type { NpcLevel } from '../rig/bones';
import { portraitMaterial, type MaterialOptions } from './material';

interface Entry {
  material: ReturnType<typeof portraitMaterial>;
  subscribers: Set<() => void>;
}

const fallback = {};
const owners = new WeakMap<object,Map<string,Entry>>();

/** Skinned speakers read their palette and expression from the mesh at draw time. */
export function acquirePortrait(options: MaterialOptions, level:NpcLevel) {
  const owner = options.materialOwner ?? fallback;
  const key = JSON.stringify([level,options.tissue,options.materialMode,options.materialDebug]);
  let entries = owners.get(owner);
  if (!entries) owners.set(owner,entries = new Map());
  let entry = entries.get(key);
  if (!entry) {
    const subscribers = new Set<() => void>();
    const material = portraitMaterial({...options,onMaterialReady() {
      for (const notify of subscribers) notify();
    }},level);
    entries.set(key,entry = {material,subscribers});
  }
  const notify = () => options.onMaterialReady?.();
  entry.subscribers.add(notify);
  return {
    material:entry.material,
    release() {
      if (!entry.subscribers.delete(notify) || entry.subscribers.size) return;
      entries.delete(key);
      entry.material.dispose();
    }
  };
}
