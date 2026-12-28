// Heads in grey clay. The sheets of the plan: npm run clay. Some of them, here: npm run clay -- renders people crowd
// Anything else: npm run clay -- picture.jpg '{"races":["human","orc"],"views":["front","side"],"plain":true}' [picture.jpg '{...}' ...]
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const FLAGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const RACES = ['human', 'elf', 'darkElf', 'dwarf', 'orc', 'goblin'];
const ALL = { races: RACES, views: ['front', 'threeQuarter', 'side'] };
const KINDS = { man: {}, woman: { woman: 1 }, 'old man': { age: 1 }, 'old woman': { woman: 1, age: 1 }, heavy: { weight: 1 }, thin: { weight: -1 } };
const MOVES = { closed: {}, open: { open: 1 }, smile: { smile: 1, open: 0.12 }, round: { round: 1, open: 0.45 }, wide: { wide: 1, open: 0.25 }, snarl: { snarl: 1, open: 0.2 } };
const EXPRESSIONS = { calm: {}, sad: { sad: 1 }, angry: { angry: 1, snarl: 0.5 }, surprised: { surprised: 1, open: 0.3 }, pained: { pained: 1, open: 0.2 }, blink: { blink: 1 } };
const LOOKS = { ahead: {}, left: { target: [2, 0, 6] }, right: { target: [-2, 0, 6] }, up: { gaze: [0, 0.28] }, down: { gaze: [0, -0.28] }, closing: { blink: 0.6 } };
const eyes = (poses) => ({ size: 320, columns: 6, views: ['front'], close: true, people: RACES.flatMap(race =>
  Object.entries(poses).map(([label, moves]) => ({ race, label: race + ' ' + label, moves }))) });
const AGES = [0, 0.1, 0.5, 0.2, 0.8, 0];
const WEIGHTS = [0, -0.3, 0.4, 0, -0.2, 0.6];
const SHEETS = {
  expressions: eyes(EXPRESSIONS),
  gaze: eyes(LOOKS),
  heads: { size: 330 },
  'heads-plain': { size: 260, plain: true },
  'heads-close': { size: 480, close: true, views: ['front', 'threeQuarter', 'under'] },
  // What sex, years and weight do to the middle of a race.
  people: { size: 300, columns: 6, views: ['threeQuarter'], people: RACES.flatMap((race) => Object.entries(KINDS).map(([kind, traits]) => ({ race, label: `${race} ${kind}`, ...traits }))) },
  // What jaw and lips can do.
  mouths: { size: 300, columns: 6, views: ['front'], mouth: true, people: RACES.flatMap((race) => Object.entries(MOVES).map(([move, moves]) => ({ race, label: `${race} ${move}`, moves }))) },
  // The first 0.8 seconds of talk.
  talk: { size: 225, columns: 8, views: ['front'], mouth: true, people: RACES.flatMap((race) => Array.from({ length: 8 }, (_, i) => ({ race, label: `${race} ${(i * 0.1 + 0.1).toFixed(1)} s`, talking: i * 0.1 + 0.1 }))) },
  // Six of each race as they come.
  crowd: { size: 300, columns: 6, views: ['front'], people: RACES.flatMap((race) => AGES.map((age, i) => ({ race, label: `${race} ${i + 1}`, id: `p${i}`, woman: i % 2, age, weight: WEIGHTS[i] }))) }
};
const server = await createServer({ logLevel: 'error', server: { port: 5288, host: '127.0.0.1', hmr: false, open: false } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, channel: 'chromium', args: FLAGS }).catch(() => chromium.launch({ headless: true, channel: 'chrome', args: FLAGS }));
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.error(error.message));
  page.on('console', (message) => { if (message.type() === 'error') console.error(message.text().slice(0, 600)); });
  await page.route('**/clay-room', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Clay</title>' }));
  await page.goto(`${server.resolvedUrls.local[0]}clay-room`);
  const given = process.argv.slice(2);
  const own = given[1]?.startsWith('{');
  const [folder = 'docs/images', ...names] = own ? [] : given;
  const jobs = own
    ? given.flatMap((file, i) => (i % 2 === 0 ? [[file, JSON.parse(given[i + 1] ?? '{}')]] : []))
    : (names.length ? names : ['heads', 'heads-plain', 'people', 'crowd', 'mouths', 'talk', 'expressions']).map((name) => [`${folder}/clay-${name}.jpg`, SHEETS[name]]);
  for (const [file, shot] of jobs) {
    const { image, notes } = await page.evaluate(async (shot) => (await import('/src/dev/clay.ts')).clay(shot), { ...ALL, ...shot });
    await writeFile(file, Buffer.from(image, 'base64'));
    console.log([file, ...notes].join('\n  '));
  }
} finally {
  await browser?.close();
  await server.close();
}
