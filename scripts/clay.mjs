// Heads in grey clay: npm run clay -- picture.jpg '{"races":["human","orc"],"views":["front","side"],"plain":true}' [picture.jpg '{...}' ...]
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const FLAGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
const ALL = { races: ['human', 'darkElf', 'orc', 'goblin'], views: ['front', 'threeQuarter', 'side'] };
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
  const jobs = process.argv.slice(2);
  if (jobs.length === 0) jobs.push('renders/clay.jpg', '{}');
  for (let i = 0; i < jobs.length; i += 2) {
    const { image, notes } = await page.evaluate(async (shot) => (await import('/src/dev/clay.ts')).clay(shot), { ...ALL, ...JSON.parse(jobs[i + 1] ?? '{}') });
    await writeFile(jobs[i], Buffer.from(image, 'base64'));
    console.log([jobs[i], ...notes].join('\n  '));
  }
} finally {
  await browser?.close();
  await server.close();
}
