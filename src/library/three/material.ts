import { TissueMaterial } from './TissueMaterial';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { acquireTiles, type MaterialMode, type Tiles } from './materialTiles';
import { simpleSurface } from './tileSurface';
import type { NpcLevel } from '../rig/bones';
import { LookTable } from './LookTable';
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
  const activity = tiles ? uniform(0).onObjectUpdate(({object}: {object: THREE.Object3D | null}) => (object?.userData.npcTension as number | undefined) ?? 0) : undefined;
  const input=(key:string,fallback:number)=>uniform(fallback).onObjectUpdate(({object}:{object:THREE.Object3D|null})=>{
    const n=object?.userData[key];
    return Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;
  });
  const surface = npcSurface(npcLooks().texture,row,tiles,activity,tissue ? {
    rain:input('rain',0), effort:input('effort',0), exposure:input('exposure',.5)
  }:undefined);
  if (tiles) material.anisotropyNode = surface.flow;
  material.colorNode = surface.color;
  material.aoNode = surface.occlusion;
  material.roughnessNode = surface.roughness;
  material.metalnessNode = surface.metalness;
  material.emissiveNode = surface.emissive;
  material.normalNode = bumped(surface.height);
  material.diffuseRoughnessNode = surface.nap;
  return material;
}

/** The material of everybody who has a skeleton of their own. The row is read from `userData.npcRow` of the mesh. */
export function npcMaterial(): THREE.MeshPhysicalNodeMaterial {
  if (shared) return shared;
  const row = uniform(0).onObjectUpdate(({ object }: { object: THREE.Object3D | null }) => (object?.userData.npcRow as number | undefined) ?? 0);
  shared = dressMaterial(new THREE.MeshPhysicalNodeMaterial(), row);
  shared.name = 'npc';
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
  const material=options.tissue && options.materialMode==='hybrid' ? new TissueMaterial() : new THREE.MeshPhysicalNodeMaterial();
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
