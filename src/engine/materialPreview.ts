import { mode } from '../config/materials.generated.json';
import type { LabStage } from './LabStage';
import type { NpcObjectOptions } from '../library/three/index';

export function materialPreview(stage:LabStage):NpcObjectOptions {
  const values=new URLSearchParams(location.search);
  const selected=values.get('materials') ?? mode;
  return {
    materialMode:selected==='hybrid'||selected==='reduced' ? selected : 'procedural',
    materialOwner:stage.renderer,
    materialDebug:values.get('materialDebug') ?? '',
    onMaterialReady:()=>stage.invalidate()
  };
}

let cached: { query:string; gait:'slow'|'walk'|'run'|'sprint'|null; rate:number } | undefined;
export function motionPreview(query:string) {
  if (cached?.query===query) return cached;
  const params=new URLSearchParams(query);
  const gait=params.get('gait'), rate=Number(params.get('rate')??1);
  if (gait!==null && gait!=='slow' && gait!=='walk' && gait!=='run' && gait!=='sprint') throw new Error('Unknown gait');
  if (![.25,.5,1].includes(rate)) throw new Error('Invalid playback rate');
  cached={query,gait,rate};
  return cached;
}
