import { buildMesh, resolveBeing } from '../package-dist/index.js';
import { NPC_PRESETS, presetRecipe } from '../package-dist/presets.js';
import { chartMetrics, intersection } from './uv-metrics.mjs';
import assert from 'node:assert/strict';
const triangle=[[0,0],[1,0],[0,1]];
assert.equal(intersection(triangle,[[1,1],[1,0],[0,1]]),0);
assert.equal(intersection(triangle,triangle),0.5);
const recipes=process.argv.includes('--all') ? NPC_PRESETS.map(({id})=>presetRecipe(id,'audit-'+id)) :
  ['orc','goblin','human','darkElf'].map(race=>({npcId:'uv-audit-1',race}));
for (const recipe of recipes) {
  const dna=resolveBeing({...recipe,revision:3});
  for(const level of ['near','middle','far']){
    const mesh=buildMesh(dna,level);
    const owner=new Uint32Array(mesh.position.length/3);
    const lists=mesh.charts.map(({start,count},i)=>{ owner.fill(i,start,start+count); return []; });
    for(let f=0;f<mesh.index.length;f+=3) lists[owner[mesh.index[f]]].push(f/3);
    const charts=mesh.charts.map((chart,i)=>chartMetrics(mesh,chart,lists[i]));
    const count=charts.reduce((sum,c)=>sum+c.failures.length,0);
    if(count || charts.some(c=>c.flips)) process.exitCode=1;
    const bytes=Object.values(mesh).reduce((n,x)=>n+(x?.byteLength??0),0);
    console.log(JSON.stringify({recipe,level,bytes,count,charts}));
  }
}
