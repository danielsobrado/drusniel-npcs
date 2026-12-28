import { checkActivities } from './check-activities.mjs';
/** Compiles config/*.yaml into src/config/*.generated.json. `--check` fails when a result is stale. */
import { readFile, writeFile } from 'node:fs/promises';
import { checkAppearance } from './check-appearance.mjs';
import yaml from 'js-yaml';
import { checkQuality, checkQualityTests } from './check-quality.mjs';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
const checks = { activities: checkActivities, quality: checkQuality, 'quality-tests': checkQualityTests };
// What only tests read stays out of the sources, and so out of every bundle.
const places = { 'quality-tests': 'tests/quality-tests.generated.json' };
for (const name of ['races', 'wardrobe', 'creatures', 'lab', 'activities', 'appearance', 'quality', 'quality-tests', 'anatomy', 'head-variation']) {
  const path = places[name] ?? `src/config/${name}.generated.json`;
  const output = new URL(path, root);
  const data = yaml.load(await readFile(new URL(`config/${name}.yaml`, root), 'utf8'));
  if (name === 'appearance') checkAppearance(data, yaml.load(await readFile(new URL('config/wardrobe.yaml', root), 'utf8')).cultures);
  checks[name]?.(data);
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (!check) await writeFile(output, text);
  else if ((await readFile(output, 'utf8').catch(() => '')).replaceAll('\r\n', '\n') !== text) {
    console.error(`${path} is stale: run npm run generate:config`);
    process.exit(1);
  }
}
