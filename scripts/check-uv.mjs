import { buildMesh, resolveBeing } from '../package-dist/index.js';
import { NPC_PRESETS, presetRecipe } from '../package-dist/presets.js';
import { chartMetrics, intersection } from './uv-metrics.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { unwrap } = JSON.parse(readFileSync(new URL('../src/config/materials.generated.json',import.meta.url),'utf8'));
const at=process.argv.indexOf('--revision');
const revision=at<0 ? 3 : Number(process.argv[at+1]);
assert.ok([3,4].includes(revision));
const portrait = new Set(['face','mouth','eye','teeth','tusk']);
const triangle=[[0,0],[1,0],[0,1]];
assert.equal(intersection(triangle,[[1,1],[1,0],[0,1]]),0);
assert.equal(intersection(triangle,triangle),0.5);
const recipes=process.argv.includes('--all') ? NPC_PRESETS.map(({id})=>presetRecipe(id,'audit-'+id)) :
  ['orc','goblin','human','darkElf'].map(race=>({npcId:'uv-audit-1',race}));
for (const recipe of recipes) {
  const dna=resolveBeing({...recipe,revision});
  for(const level of ['near','middle','far']){
    const mesh=buildMesh(dna,level);
    const owner=new Int32Array(mesh.position.length/3).fill(-1);
    const lists=mesh.charts.map(({start,count},i)=>{ owner.fill(i,start,start+count); return []; });
    for(let f=0;f<mesh.index.length;f+=3) {
      const chart=owner[mesh.index[f]];
      if (!lists[chart] || owner[mesh.index[f+1]]!==chart || owner[mesh.index[f+2]]!==chart) {
        throw new Error(`${recipe.npcId} ${level} triangle ${f/3} crosses chart bounds`);
      }
      lists[chart].push(f/3);
    }
    const charts=mesh.charts.map((chart,i)=>chartMetrics(mesh,chart,lists[i]));
    const count=charts.reduce((sum,c)=>sum+c.failures.length,0);
    const stretchFailures = [];
    charts.forEach((chart,i) => {
      if (!portrait.has(chart.role)) return;
      const limit = i===0 ? unwrap.faceStretch : unwrap.secondaryStretch;
      if (chart.stretch[1]>limit) stretchFailures.push({i,role:chart.role,limit,p95:chart.stretch[1]});
    });
    if(count || stretchFailures.length || charts.some(c=>c.flips)) process.exitCode=1;
    const bytes=Object.values(mesh).reduce((n,x)=>n+(x?.byteLength??0),0);
    console.log(JSON.stringify({recipe,level,bytes,count,stretchFailures,charts}));
  }
}
