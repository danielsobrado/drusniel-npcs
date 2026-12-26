/** Compiles config/*.yaml into src/config/*.generated.json. `--check` fails when a result is stale. */
import { readFile, writeFile } from 'node:fs/promises';
import yaml from 'js-yaml';

const root = new URL('../', import.meta.url);
const check = process.argv.includes('--check');
for (const name of ['races', 'wardrobe', 'creatures', 'lab']) {
  const output = new URL(`src/config/${name}.generated.json`, root);
  const text = `${JSON.stringify(yaml.load(await readFile(new URL(`config/${name}.yaml`, root), 'utf8')), null, 2)}\n`;
  if (!check) await writeFile(output, text);
  else if ((await readFile(output, 'utf8').catch(() => '')).replaceAll('\r\n', '\n') !== text) {
    console.error(`src/config/${name}.generated.json is stale: run npm run generate:config`);
    process.exit(1);
  }
}
