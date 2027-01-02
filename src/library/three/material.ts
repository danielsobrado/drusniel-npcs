import { SkinMaterial } from './SkinMaterial';
import { TissueMaterial } from './TissueMaterial';
import * as THREE from 'three/webgpu';
import { normalMap, normalViewGeometry, normalize, uniform } from 'three/tsl';
import { acquireTiles, type MaterialMode, type Tiles } from './materialTiles';
import { simpleSurface } from './tileSurface';
import type { NpcLevel } from '../rig/bones';
import { LookTable } from './LookTable';
import { applySkirtDrape } from './skirtDrape';
import { bumped, npcSurface } from './surface';

let table: LookTable | null = null;
let shared: THREE.MeshPhysicalNodeMaterial | null = null;

/** The looks of all people. One table for the page, so that they share one material and one pipeline. */
export function npcLooks(): LookTable {
  table ??= new LookTable();
  return table;
}

/** Puts the surface of a person on a material. `row` is the person's row in the look table. */
export function dressMaterial(material: THREE.MeshPhysicalNodeMaterial, row: unknown, tiles?: Tiles, tissue=false): THREE.MeshPhysicalNodeMaterial {
  const tension = new THREE.Vector4();
  const activity = uniform(tension).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => {
    const raw = object?.userData.npcTension as number | readonly [number, number, number] | undefined;
    const blinkRaw = object?.userData.npcBlink as number | undefined;
    const blink = typeof blinkRaw === 'number' && Number.isFinite(blinkRaw) ? Math.max(0, Math.min(1, blinkRaw)) : 0;
    if (Array.isArray(raw)) return tension.set(raw[0] ?? 0, raw[1] ?? 0, raw[2] ?? 0, blink);
    const scalar = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
    return tension.set(scalar, scalar, scalar, blink);
  });
  const input=(key:string,fallback:number)=>uniform(fallback).onObjectUpdate(({object}:{object:THREE.Object3D|null})=>{
    const n=object?.userData[key];
    return Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;
  });
  const surface = npcSurface(npcLooks().texture,row,tiles,activity,tissue ? {
    rain:input('rain',0), effort:input('effort',0), exposure:input('exposure',.5)
  }:undefined);
  material.anisotropyNode = surface.flow;
  material.colorNode = surface.color;
  material.opacityNode = surface.opacity;
  material.alphaTest = 0.45;
  material.aoNode = surface.occlusion;
  material.roughnessNode = surface.roughness;
  material.metalnessNode = surface.metalness;
  material.emissiveNode = surface.emissive;
  const heightNormal = bumped(surface.height);
  // Both are directions in the view, so pores add only how far they lean from the bare surface. Laid on as if they were
  // in the map's space, they would double every slope of a face.
  material.normalNode = surface.poreNormal
    ? normalize(heightNormal.add((normalMap(surface.poreNormal) as unknown as typeof heightNormal).sub(normalViewGeometry).mul(surface.poreMask.mul(0.9))))
    : heightNormal;
  material.diffuseRoughnessNode = surface.nap;
  material.sheenNode = surface.sheen;
  material.sheenRoughnessNode = surface.sheenRoughness;
  material.specularIntensityNode = surface.mirror;
  material.clearcoatNode = surface.clearcoat;
  material.clearcoatRoughnessNode = surface.clearcoatRoughness;
  applySkirtDrape(material);
  return material;
}

/** The material of everybody who has a skeleton of their own. The row is read from `userData.npcRow` of the mesh. */
export function npcMaterial(): THREE.MeshPhysicalNodeMaterial {
  if (shared) return shared;
  const row = uniform(0).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => (object?.userData.npcRow as number | undefined) ?? 0);
  shared = dressMaterial(new SkinMaterial(), row);
  shared.name = 'npc';
  const lease = acquireTiles(shared);
  shared.addEventListener('dispose', () => lease.release());
  void lease.ready.then((tiles) => {
    if (!shared || !tiles) return;
    dressMaterial(shared, row, tiles);
    shared.needsUpdate = true;
  });
  return shared;
}


export interface MaterialOptions {
  readonly tissue?:boolean;
  readonly materialMode?: MaterialMode;
  readonly materialOwner?: object;
  readonly materialDebug?: string;
  readonly onMaterialReady?: () => void;
}

export function previewMaterial(row:unknown, options:MaterialOptions, close:boolean, far:boolean){
  const material=options.tissue && options.materialMode==='hybrid' ? new TissueMaterial() : far ? new THREE.MeshPhysicalNodeMaterial() : new SkinMaterial();
  const apply=(tiles?:Tiles)=>simpleSurface(material,npcLooks().texture,row,tiles,options.materialDebug);
  if(options.tissue && options.materialMode!=='hybrid') dressMaterial(material,row,undefined,true);
  else if(far) apply();
  else if(options.materialMode==='reduced') dressMaterial(material,row,undefined,options.tissue);
  else {
    dressMaterial(material,row,undefined,options.tissue);
    let disposed=false;
    const lease=acquireTiles(options.materialOwner);
    material.addEventListener('dispose',()=>{disposed=true;lease.release();});
    void lease.ready.then(tiles=>{
      if(!disposed && tiles){
        if (close && !options.materialDebug) {
          dressMaterial(material,row,tiles,options.tissue);
          material.needsUpdate = true;
        } else apply(tiles);
        options.onMaterialReady?.();
      }
    });
  }
  return material;
}

export function portraitMaterial(options:MaterialOptions, level:NpcLevel = 'near'){
  const row=uniform(0).onObjectUpdate(({object}:{object:THREE.Object3D|null})=>(object?.userData.npcRow as number|undefined)??0);
  return previewMaterial(row,options,level==='near',level==='far');
}
