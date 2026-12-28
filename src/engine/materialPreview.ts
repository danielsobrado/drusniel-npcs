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
