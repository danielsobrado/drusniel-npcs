import { checkActivities } from './check-activities.mjs';
/** Compiles config/*.yaml into src/config/*.generated.json. `--check` fails when a result is stale. */
import { readFile, writeFile } from 'node:fs/promises';
import { checkAppearance } from './check-appearance.mjs';
import yaml from 'js-yaml';
import { checkQuality, checkQualityTests } from './check-quality.mjs';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
import { realism, locomotion } from './check-realism.mjs';
const checks = { realism, locomotion, activities: checkActivities, quality: checkQuality, 'quality-tests': checkQualityTests };
// What only tests read stays out of the sources, and so out of every bundle.
const places = { 'quality-tests': 'tests/quality-tests.generated.json' };
for (const name of ['races', 'wardrobe', 'creatures', 'lab', 'activities', 'appearance', 'quality', 'quality-tests', 'anatomy', 'head-variation', 'face-motion', 'portrait', 'materials', 'realism', 'locomotion', 'skin']) {
  const path = places[name] ?? `src/config/${name}.generated.json`;
  const output = new URL(path, root);
  const data = yaml.load(await readFile(new URL(`config/${name}.yaml`, root), 'utf8'));
  if (name === 'appearance') checkAppearance(data, yaml.load(await readFile(new URL('config/wardrobe.yaml', root), 'utf8')).cultures);
  if (name === 'materials') {
    const sizes = Object.values(data.tiers);
    const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 8192 && !(n & (n-1));
    if (!['procedural','reduced','hybrid'].includes(data.mode) || !valid(data.tile.resolution)
      || !Number.isInteger(data.protectedMip) || data.protectedMip < 0 || data.protectedMip > 4
      || !Number.isInteger(data.unwrap.iterations) || data.unwrap.iterations < 1 || data.unwrap.iterations > 100
      || !Number.isInteger(data.unwrap.seamDepth) || data.unwrap.seamDepth < 0 || data.unwrap.seamDepth > 4
      || !(data.unwrap.faceStretch > 1 && data.unwrap.secondaryStretch >= data.unwrap.faceStretch) || !(data.unwrap.outlierShare > 0 && data.unwrap.outlierShare < 1)
      || !(data.unwrap.damping > 0 && data.unwrap.damping < 2)
      || !(data.unwrap.areaFloor > 0 && data.unwrap.areaFloor < 1)
      || !(data.unwrap.minimumAreaRatio > 0 && data.unwrap.minimumAreaRatio < 1) || !(data.unwrap.tolerance > 0)
      || !Number.isInteger(data.tile.cells) || data.tile.cells*2 > data.tile.resolution || data.tile.cavity > 1
      || sizes.some((n,i) => !valid(n) || (i && n >= sizes[i-1]))
      || [...Object.values(data.cache), ...Object.values(data.tile)].some(n => !(Number.isFinite(n) && n>0))) {
      throw new Error('Invalid procedural material settings');
    }
  }
  if (name === 'face-motion') {
    const { eyes, moods } = data;
    for (const key of ['yaw','pitch','closest','lowerShare','follow','clearance','cornea','corneaArc','crease']) {
      if (!Number.isFinite(eyes[key]) || eyes[key] <= 0) throw new Error('Invalid eye setting ' + key);
    }
    if (eyes.lowerShare >= 0.5 || eyes.clearance <= 1 + eyes.cornea || eyes.yaw >= Math.PI/2 || eyes.pitch >= Math.PI/2) {
      throw new Error('Invalid eyelid travel or gaze limits.');
    }
    for (const mood of ['sad','angry','surprised','pained']) {
      for (const key of ['inner','outer','pinch','closure']) {
        const value = moods[mood]?.[key];
        if (!Number.isFinite(value) || Math.abs(value) > (key === 'closure' ? 1 : 0.05)) throw new Error('Invalid expression ' + mood);
      }
      for (const key of ['frown','stretch','lift','cheek','pout']) {
        const value = moods[mood]?.[key];
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`Invalid ${key} of expression ${mood}`);
      }
    }
  }
  checks[name]?.(data);
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (!check) await writeFile(output, text);
  else if ((await readFile(output, 'utf8').catch(() => '')).replaceAll('\r\n', '\n') !== text) {
    console.error(`${path} is stale: run npm run generate:config`);
    process.exit(1);
  }
}
