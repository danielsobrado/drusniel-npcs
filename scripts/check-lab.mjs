// Uses the Lab as somebody would, in a browser without a window: npm run lab:check
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const FLAGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'];
const server = await createServer({ logLevel: 'silent', server: { port: 5294, strictPort: true, host: '127.0.0.1', hmr: false, open: false } });
let browser;
let failed = false;
const check = (fine, what, more = '') => {
  if (!fine) failed = true;
  console.log(`${fine ? 'ok    ' : 'FAILED'} ${what}${more === '' ? '' : `: ${typeof more === 'string' ? more : JSON.stringify(more)}`}`);
};
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, channel: 'chrome', args: FLAGS });
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true })).newPage();
  const errors = [];
  const files = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text().slice(0, 300)));
  page.on('download', (download) => files.push(download.suggestedFilename()));
  await page.goto('http://127.0.0.1:5294/');
  await page.waitForFunction(() => window.npcLab?.idle, null, { timeout: 60_000 });
  console.log(await page.evaluate(async () => {
    const { vendor, architecture } = (await navigator.gpu?.requestAdapter())?.info ?? {};
    return `${navigator.userAgent.match(/Chrome\/\d+/u)?.[0]}, ${vendor} ${architecture}, ${window.npcLab.tools.stage.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL'}`;
  }));

  // A hundred edits, faster than anybody can make them, while pictures of others are wanted.
  const edits = await page.evaluate(async () => {
    const lab = window.npcLab;
    const { store, person, variations } = lab.tools;
    if (!variations.open) variations.toggle();
    variations.more();
    const orderedBy = performance.now() + 5000;
    let pictures = 0;
    while (pictures === 0 && performance.now() < orderedBy) {
      await new Promise((done) => setTimeout(done, 2));
      const { waiting, building } = lab.builder.state;
      pictures = waiting + building;
    }
    const set = (height) => {
      const { project } = store;
      store.update({ ...project, recipe: { ...project.recipe, overrides: { ...project.recipe.overrides, body: { ...project.recipe.overrides?.body, height } } } });
    };
    for (let i = 0; i < 100; i += 1) {
      set(1.5 + i * 0.004);
      await new Promise((done) => setTimeout(done, 5));
    }
    const until = performance.now() + 20_000;
    while (performance.now() < until && !(lab.idle && Math.abs((person.npc?.dna.body.height ?? 0) - 1.896) < 1e-6)) await new Promise((done) => setTimeout(done, 50));
    return { height: person.npc?.dna.body.height, wanted: store.project.recipe.overrides.body.height, pictures };
  });
  check(Math.abs(edits.height - edits.wanted) < 1e-6 && edits.pictures > 0, '100 edits end on the last, with pictures of others pending', edits);
  const paint = await page.evaluate(async () => {
    const lab = window.npcLab;
    const { store, variations } = lab.tools;
    variations.toggle();
    await new Promise((done) => setTimeout(done, 300));
    const start = lab.builder.next;
    store.update({ ...store.project, recipe: { ...store.project.recipe, overrides: { ...store.project.recipe.overrides, palette: { main: '#884422' } } } });
    await new Promise((done) => setTimeout(done, 1500));
    return { jobs: lab.builder.next - start };
  });
  check(paint.jobs === 0, 'another colour builds nothing', paint);

  const state = () => page.evaluate(() => {
    const lab = window.npcLab;
    const { renderer } = lab.tools.stage;
    return { target: renderer.getRenderTarget() === null, tone: renderer.toneMapping };
  });
  // Whatever is done beside the stage, no frame of it may find a target of somebody else's.
  await page.evaluate(() => {
    window.astray = 0;
    const { renderer } = window.npcLab.tools.stage;
    const { render } = renderer;
    const { scene } = window.npcLab.tools.stage;
    renderer.render = function (drawn, camera) {
      if (drawn === scene && camera === window.npcLab.tools.stage.camera && renderer.getRenderTarget() !== null) window.astray += 1;
      return render.call(this, drawn, camera);
    };
  });
  const start = await state();
  const dialog = page.locator('.export-dialog');
  const opened = await page.evaluate(() => {
    const begun = performance.now();
    document.querySelector('[data-command="export"]').click();
    return { ms: Math.round(performance.now() - begun), open: document.querySelector('.export-dialog').open, counting: document.querySelectorAll('.export-dialog [data-size]').length };
  });
  check(opened.open && opened.ms < 100, 'the export dialog opens at once', opened);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-size]')].every(({ textContent }) => /triangles/u.test(textContent)), null, { timeout: 20_000 });
  check(true, 'counts arrive', (await page.locator('[data-size]').allTextContents()).join(' | '));

  const status = page.locator('.export-dialog [data-status]');
  for (const stage of ['Building', 'Baking', 'Writing', 'Numbers', 'Checking']) {
    await page.locator('.export-dialog [name="packing"][value="meshopt"], .export-dialog input[value="meshopt"]').first().check({ force: true });
    await page.evaluate((wanted) => {
      const words = document.querySelector('.export-dialog [data-status]');
      window.seen = [];
      const watch = new MutationObserver(() => {
        window.seen.push(words.textContent);
        if (!words.textContent.startsWith(wanted)) return;
        watch.disconnect();
        document.querySelector('.export-dialog [data-cancel]').click();
      });
      watch.observe(words, { childList: true, characterData: true, subtree: true });
      document.querySelector('.export-dialog [data-export]').click();
    }, stage);
    const seen = await page.waitForFunction(() => /Cancelled|did not work/u.test(document.querySelector('.export-dialog [data-status]').textContent), null, { timeout: 30_000 }).then(() => true, () => false);
    check(seen && (await status.textContent()) === 'Cancelled.' && files.length === 0, `cancelled at ${stage}, no file`, { said: await page.evaluate(() => window.seen), status: await status.textContent() });
  }
  await page.locator('.export-dialog [data-export]').click();
  await dialog.waitFor({ state: 'hidden', timeout: 40_000 });
  await page.waitForTimeout(500);
  check(files.length === 1, 'then it is saved, once', files);
  check(JSON.stringify(await state()) === JSON.stringify(start), 'the renderer is as it was');

  // A walk through the plaza: everybody is accounted for in every frame.
  await page.evaluate(() => window.npcLab.tools.store.update({ ...window.npcLab.tools.store.project, mode: 'plaza' }));
  await page.waitForFunction(() => window.npcLab.idle && window.npcLab.tools.plaza.town, null, { timeout: 60_000 });
  const plaza = await page.evaluate(async () => {
    const { plaza: scene, stage } = window.npcLab.tools;
    const { crowd, close } = scene.town;
    const result = { frames: 0, people: crowd.people.length, lost: 0, mostClose: 0, pictures: 0, culled: 0, unmatched: 0, apart: 0, p50Ms: 0, p95Ms: 0 };
    const deltas = [];
    const begun = performance.now();
    let lastNow = begun;
    stage.controls.enabled = false;
    await new Promise((done) => {
      const step = () => {
        const now = performance.now();
        const t = (now - begun) / 12_000;
        if (t >= 1) return done();
        if (result.frames > 0) deltas.push(now - lastNow);
        lastNow = now;
        const angle = t * Math.PI * 4;
        const reach = 3 + 45 * Math.abs(Math.sin(t * Math.PI * 2));
        stage.camera.position.set(Math.sin(angle) * reach, 1.7, Math.cos(angle) * reach);
        stage.controls.target.set(0, 1.2, 0);
        stage.camera.lookAt(0, 1.2, 0);
        stage.invalidate();
        const { middle, far, flat, hidden, culled, gone } = crowd.drawn;
        const all = [...close.bodies()];
        result.frames += 1;
        if (middle + far + flat + hidden + culled + gone !== crowd.people.length) result.lost += 1;
        if (crowd.people.filter((person) => person.hidden).length !== all.length) result.unmatched += 1;
        for (const [person, npc] of all) result.apart = Math.max(result.apart, Math.hypot(person.x - npc.position.x, person.z - npc.position.z), Math.abs(person.phase - npc.phase) % 1);
        result.mostClose = Math.max(result.mostClose, all.length);
        result.pictures = Math.max(result.pictures, flat);
        result.culled = Math.max(result.culled, culled);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    deltas.sort((a, b) => a - b);
    if (deltas.length) {
      result.p50Ms = Number(deltas[Math.floor(deltas.length * 0.5)].toFixed(2));
      result.p95Ms = Number(deltas[Math.floor(deltas.length * 0.95)].toFixed(2));
    }
    return result;
  });
  check(plaza.frames > 60 && plaza.lost === 0 && plaza.unmatched === 0 && plaza.mostClose > 0 && plaza.apart < 1 / 32, 'nobody is lost on the plaza', plaza);
  check(await page.evaluate(() => window.astray) === 0, 'every frame went to the stage');
  check(errors.length === 0, 'no errors', `${errors.length} ${errors[0] ?? ''}`);
} catch (error) {
  check(false, 'the check itself', error.message);
} finally {
  await browser?.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
