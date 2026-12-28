import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { LabCamera } from '../mcp/LabCamera.mjs';
import quality from '../tests/quality-tests.generated.json' with { type: 'json' };
import appearance from '../src/config/appearance.generated.json' with { type: 'json' };

const { review } = quality;
const { motion } = appearance;
const args = process.argv.slice(2);
const check = args.includes('--check');
const selected = new Set(args.filter(arg => arg !== '--check'));
const server = await createServer({ configFile:false, server:{middlewareMode:true,hmr:false,watch:null}, optimizeDeps:{noDiscovery:true} });
const jobs = new Map();
try {
  const { projectOf } = await server.ssrLoadModule('/src/dev/photograph.ts');
  const { withTrade, startProject } = await server.ssrLoadModule('/src/app/Project.ts');
  const { TRADES, HARD, FOLK, BEASTS } = await server.ssrLoadModule('/tests/fixtures.ts');
  const defaults = { time:'studio', lens:review.lens, moment:review.moment };
  const make = (subject, set) => projectOf({ ...subject, set:{...defaults,...set} });
  const pair = (subject, set) => [false,true].map(detailed => ({
    label:detailed ? 'Revision 2' : 'Revision 1', project:make(subject,{...set,detailed})
  }));
  function add(group, name, subjects, views = review.views, pass = 'shaded') {
    const key = group + '/' + name;
    if (jobs.has(key)) throw new Error('Duplicate job ' + key);
    for (const subject of subjects) {
      const restored = projectOf(subject);
      if (restored.recipe.revision !== subject.project.recipe.revision) throw new Error('Lost revision in ' + key);
    }
    if (subjects[0].label === 'Revision 1') {
      const [a,b] = subjects.map(({project})=>project);
      const comparable = ({recipe,scene,playing,level}) => JSON.stringify([{...recipe,revision:0},scene,playing,level]);
      if (a.recipe.revision !== 1 || b.recipe.revision !== 2 || comparable(a)!==comparable(b)) {
        throw new Error('Unmatched comparison in '+key);
      }
    }
    jobs.set(key,{subjects,views,pass,lock:true,width:review.width,height:review.height});
  }
  for (const [preset,clip] of Object.entries(review.subjects)) {
    const subject = {preset,npcId:'audit-'+preset};
    const set = {clip,moment:clip === 'hammer' ? motion.impact : review.moment};
    add('heroes',preset,pair(subject,set));
    for (const pass of review.passes) add('passes',preset+'-'+pass,pair(subject,set),review.views,pass);
    for (const time of review.lights) add('lights',preset+'-'+time,pair(subject,{...set,time}));
    const levels = ['near','middle','far'].map(level => ({label:level,project:make(subject,{...set,detailed:true,level})}));
    add('levels',preset,levels,['front','side','back']);
    if (clip === 'hammer') add('strikes',preset,[0,motion.anticipation,motion.impact,motion.rebound,1].map(moment =>
      ({label:String(moment),project:make(subject,{...set,detailed:true,moment})})),['hands','side']);
  }
  const { ACTIVITIES } = await server.ssrLoadModule('/src/library/motion/activities.ts');
  for (const clip of ACTIVITIES) {
    const right = review.activityProps[clip] ?? 'none';
    const frames = review.activityPhases.map(moment=>({label:clip+' '+moment,
      project:make({preset:'farmer',npcId:'audit-farmer'},{detailed:true,clip,moment,'wear-right':right,'wear-left':'none'})}));
    add('activities',clip,frames,['threeQuarter','side','hands']);
  }
  const { RACE_IDS, CULTURE_IDS } = await server.ssrLoadModule('/src/library/catalog.ts');
  for (const race of RACE_IDS) {
    add('guards',race,pair({preset:'border-pikeman',npcId:'audit-border-pikeman'},{race,clip:'guard'}),['front','side','back']);
    for (const index of [0,1]) {
      const npcId = 'visual-review-'+race+'-'+index;
      add('holdout',npcId,pair({preset:'neighbour',npcId},{race,clip:'talk'}));
    }
  }
  for (const culture of CULTURE_IDS) {
    add('cuts',culture,pair({preset:'smith',npcId:'audit-smith'},{culture}),['front','side','back']);
  }
  const smith = make({preset:'smith',npcId:'audit-smith'},{detailed:true});
  add('wardrobe','same-person',review.wardrobe.map(id => ({label:id,project:withTrade(smith,id)})),['face','front','back']);
  for (const [group, fixtures] of Object.entries({trades:TRADES,hard:HARD,folk:FOLK})) {
    for (const {id,recipe} of fixtures) add(group,id,pair({project:{...startProject(),recipe}},{}),['face','threeQuarter']);
  }
  for (const {id,recipe} of BEASTS) add('creatures',id,[{project:make({creature:id,npcId:recipe.creatureId},{})}],['front','side']);
} finally {
  await server.close();
}

const groups = new Set([...jobs.keys()].map(name => name.split('/')[0]));
for (const group of selected) if (!groups.has(group)) throw new Error('Choose from '+[...groups].join(', '));
if (!selected.size && !check) selected.add('heroes');
const chosen = [...jobs].filter(([key]) => !selected.size || selected.has(key.split('/')[0]));
console.log(chosen.length+' sheets. Available groups: '+[...groups].join(', '));
if (!check) {
  const head = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const root = 'renders/visual/'+head.slice(0,10)+'-'+Date.now();
  const camera = new LabCamera();
  try {
    for (const [name,shot] of chosen) {
      const {image,manifest,notes} = await camera.call('photograph',shot);
      const path = root+'/'+name;
      await mkdir(path.slice(0,path.lastIndexOf('/')),{recursive:true});
      await writeFile(path+'.jpg',Buffer.from(image,'base64'));
      await writeFile(path+'.json',JSON.stringify({head,shot,manifest,notes},null,2));
      console.log(path);
    }
  } finally { await camera.close(); }
}
