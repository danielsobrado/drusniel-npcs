import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const IDLE_MS = 5 * 60_000;
const VIEWPORT = { width: 900, height: 700 };
const FLAGS = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--hide-scrollbars'];

/** The Lab in a browser without a window, on a server of its own. Opens at the first picture, sees every edit, and closes when it is not used. */
export class LabCamera {
  #server = null;
  #browser = null;
  #page = null;
  #stale = true;
  #queue = Promise.resolve();
  #timer = null;
  #errors = [];

  /** Runs a function of src/dev/photograph.ts in the Lab. Calls wait for one another. */
  call(name, ...args) {
    const work = this.#queue.then(() => this.#call(name, args));
    this.#queue = work.catch(() => undefined);
    return work;
  }

  async close() {
    clearTimeout(this.#timer);
    const [browser, server] = [this.#browser, this.#server];
    this.#browser = this.#server = this.#page = null;
    this.#stale = true;
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
  }

  async #call(name, args) {
    clearTimeout(this.#timer);
    try {
      const page = await this.#open();
      return await page.evaluate(async ([fn, given]) => {
        const studio = await import('/src/dev/photograph.ts');
        const needsApp = fn === 'photograph' || fn === 'model' || fn === 'readModel';
        return studio[fn](...(needsApp ? [window.npcLab, ...given] : given));
      }, [name, args]);
    } catch (error) {
      const seen = this.#errors.splice(0).slice(-4);
      throw new Error([error.message.split('\n')[0].replace(/^page\.evaluate: (Error: )?/u, ''), ...seen].join('\n'));
    } finally {
      this.#timer = setTimeout(() => void this.close(), IDLE_MS);
      this.#timer.unref();
    }
  }

  async #open() {
    if (!this.#server) {
      // Nothing may be printed: over stdio, stdout belongs to the protocol.
      this.#server = await createServer({ root: ROOT, logLevel: 'silent', server: { port: 5290, host: '127.0.0.1', hmr: false, open: false } });
      const changed = () => { this.#stale = true; };
      this.#server.watcher.on('change', changed).on('add', changed).on('unlink', changed);
      await this.#server.listen();
    }
    if (!this.#browser?.isConnected()) {
      this.#browser = process.env.NPC_CHROME ? await chromium.launch({ headless:true, executablePath:process.env.NPC_CHROME, args:FLAGS }) : await chromium.launch({ headless: true, channel: 'chromium', args: FLAGS }).catch(() => chromium.launch({ headless: true, channel: 'chrome', args: FLAGS }));
      this.#page = await (await this.#browser.newContext({ viewport: VIEWPORT })).newPage();
      this.#page.on('pageerror', (error) => this.#errors.push(error.message));
      this.#page.on('console', (message) => { if (message.type() === 'error') this.#errors.push(message.text().slice(0, 600)); });
      this.#stale = true;
    }
    if (this.#stale) {
      this.#stale = false;
      this.#errors.length = 0;
      try {
        await this.#page.goto(this.#server.resolvedUrls.local[0] + (process.env.NPC_WEBGL === '1' ? '?webgl' : ''));
        await this.#page.waitForFunction(() => window.npcLab || document.querySelector('.fatal'), null, { timeout: 60_000 });
        const fatal = await this.#page.evaluate(() => document.querySelector('.fatal')?.textContent ?? '');
        if (fatal) throw new Error(fatal.replace(/\s+/gu, ' ').trim());
      } catch (error) {
        this.#stale = true;
        throw error;
      }
    }
    return this.#page;
  }
}
