import type * as THREE from 'three/webgpu';
import { abs, attribute, clamp, float, floor, int, ivec2, max, mix, normalMap, smoothstep, step, texture, textureLoad, uv, varying, vec2, vec3 } from 'three/tsl';
import { tile } from '../../config/materials.generated.json';
import { ZONE, type Zone } from '../body/MeshDraft';
import { LOOK_AGE, LOOK_MARKS } from '../look';
import { applyClothInside } from './clothInside';
import type { Tiles } from './materialTiles';

type Any = any;

/** The far graph has no tile samples, normal derivatives or microstructure. */
export function simpleSurface(material:THREE.MeshPhysicalNodeMaterial, look:THREE.Texture, row:Any, maps?:Tiles, debug=''){
  const traits=varying(attribute('traits','vec4')) as Any;
  const detail=varying(attribute('npcDetail','vec4')) as Any;
  const zone=floor(traits.x.add(0.5)) as Any;
  const is=(id:Zone):Any=>step(abs(zone.sub(ZONE[id])),0.5);
  const read=(id:Any):Any=>textureLoad(look,ivec2(int(id),int(row)));
  const own=read(zone), age=read(LOOK_AGE), marks=read(LOOK_MARKS);
  const skin=is('skin'), hair=is('hair'), cloth=max(is('main'),is('second')) as Any;
  const oil=detail.y.mul(skin), cavity=detail.z.mul(skin);
  const folds=detail.w.mul(skin);
  const trim=smoothstep(0.7,1,traits.w).mul(cloth);
  const base=mix(own.rgb,read(ZONE.trim).rgb,trim) as Any;
  const warmth=mix(vec3(1.02,0.64,0.58),vec3(0.65,0.6,0.8),smoothstep(1.2,1.8,base.b.div(max(0.001,base.r))));
  const flush=mix(base,base.mul(warmth),skin.mul(traits.z).mul(0.65)) as Any;
  const cut=skin.mul(traits.w).mul(smoothstep(0.12,0.3,marks.y));
  const dyed=mix(flush,vec3(0.47,0.45,0.41),hair.mul(detail.y).mul(detail.w.add(0.5))) as Any;
  const shade=traits.y.mul(0.86).add(0.14).sub(cavity.mul(0.12)).sub(folds.mul(0.1));
  let color=dyed.mul(max(0.08,shade)).mul(cut.mul(0.28).add(1))
    .mul(float(1).sub(cloth.mul(detail.y).mul(age.y.add(0.15)).mul(0.4)));
  let rough=own.a.sub(oil.mul(0.14));
  material.metalnessNode=is('metal').mul(0.86);
  material.emissiveNode=own.rgb.mul(is('glow')).mul(2.6);
  material.diffuseRoughnessNode=cloth.mul(0.8).add(skin.mul(0.25));
  material.anisotropyNode=vec2(0,hair.mul(tile.hairAnisotropy));
  let sheen = mix(color,vec3(1),0.35).mul(cloth.mul(0.24)).add(vec3(0.96,0.88,0.84).mul(skin.mul(0.06)));
  material.sheenRoughnessNode=mix(0.75,0.58,cloth);
  const inside = applyClothInside(cloth, color, sheen, rough);
  color = inside.color;
  sheen = inside.sheen;
  rough = inside.roughness;
  material.sheenNode=sheen;
  if(maps){
    const at=(uv() as Any).div(tile.cells*tile.spacing).add(vec2(age.w.mul(7.3),age.w.mul(3.1)));
    const a=texture(maps.surface,at) as Any, b=texture(maps.detail,at) as Any;
    const gain=b.r.sub(0.5).mul(skin).mul(0.26)
      .add(b.b.sub(0.5).mul(hair).mul(0.45)).add(b.a.sub(0.5).mul(cloth).mul(0.25));
    color=color.mul(gain.add(1));
    rough=rough.add(a.b.sub(0.54).mul(skin)).sub(b.g.mul(oil).mul(0.08));
    material.aoNode=mix(1,a.a,skin);
    const xy=a.rg.mul(2).sub(1).mul(skin);
    const packed=vec3(xy.mul(0.5).add(0.5),float(1).sub(xy.dot(xy)).max(0).sqrt().mul(0.5).add(0.5));
    material.normalNode=normalMap(packed);
    if(debug==='normal') color=packed;
    if(debug==='ao') color=vec3(a.a);
  }
  if(debug==='roughness') color=vec3(rough);
  if(debug==='mask') color=detail.yzw;
  if(debug==='uv') color=vec3((uv() as Any).mul(40).floor().dot(vec2(1)).mod(2).mul(0.65).add(0.15));
  material.colorNode=color;
  material.roughnessNode=clamp(rough,0.06,1);
  material.needsUpdate=true;
}
