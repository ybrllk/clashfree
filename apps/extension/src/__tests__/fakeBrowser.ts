import { fileURLToPath } from 'node:url';
import type { ExtensionSyncPayload } from '@clashfree/core';
import * as esbuild from 'esbuild';
import { DEFAULT_CLASHFREE_URL } from '../protocol.js';

/**
 * Runs the real background and ClashFree content scripts against a tiny in-memory browser, each with
 * its own globals as in Chrome. Storage, messaging and postMessage are all asynchronous, so the
 * scripts interleave the way they do for real.
 */

type Message = { type?: string; [key: string]: unknown };
type RuntimeListener = (message: Message, sender: unknown, sendResponse: (res: unknown) => void) => unknown;
type PageListener = (event: { source: unknown; data: unknown }) => void;

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
export const ticks = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i++) await tick();
};
export const settle = (): Promise<void> => ticks(40);

const bundle = (file: string): string =>
  esbuild.buildSync({
    entryPoints: [fileURLToPath(new URL(`../${file}`, import.meta.url))],
    bundle: true,
    format: 'iife',
    write: false,
  }).outputFiles[0]!.text;

const BACKGROUND = bundle('background.ts');
const CONTENT = bundle('content-clashfree.ts');

/** One load of the ClashFree page. A reload makes a new one and forgets everything in memory. */
class Page {
  readonly runtimeListeners: RuntimeListener[] = [];
  private readonly pageListeners: PageListener[] = [];
  private readonly window = {
    location: { origin: new URL(DEFAULT_CLASHFREE_URL).origin, pathname: '/' },
    addEventListener: (_type: string, listener: PageListener) => void this.pageListeners.push(listener),
    postMessage: (data: unknown) => {
      const copy = structuredClone(data);
      setImmediate(() => this.pageListeners.forEach((l) => l({ source: this.window, data: copy })));
    },
  };

  constructor(private readonly browser: FakeBrowser) {
    const chrome = {
      runtime: {
        onMessage: { addListener: (l: RuntimeListener) => void this.runtimeListeners.push(l) },
        sendMessage: (message: Message) => browser.send(message),
      },
    };
    new Function('chrome', 'window', 'document', CONTENT)(chrome, this.window, { documentElement: { dataset: {} } });
  }

  /** The web app's JavaScript runs: same handshake as useSolverWorker.ts, minus its duplicate filter. */
  startApp(): void {
    this.window.addEventListener('message', ({ data }) => {
      const message = data as Message;
      if (message.type === 'CLASHFREE_EXTENSION_READY') this.window.postMessage({ type: 'CLASHFREE_APP_READY' });
      if (message.type === 'CLASHFREE_EXTENSION_SYNC') {
        this.browser.applied.push((message as unknown as ExtensionSyncPayload).courses![0]!.code);
      }
    });
    this.window.postMessage({ type: 'CLASHFREE_PING_EXTENSION' });
  }
}

export class FakeBrowser {
  /** First course code of every sync the web app received, in order */
  readonly applied: string[] = [];
  /** Whether the app's JavaScript loads when a page opens */
  appLoads = true;
  page: Page | null = null;
  readonly storage: Record<string, unknown> = {};
  private readonly backgroundListeners: RuntimeListener[] = [];

  constructor() {
    const chrome = {
      runtime: { onMessage: { addListener: (l: RuntimeListener) => void this.backgroundListeners.push(l) } },
      storage: {
        local: {
          get: async (keys: string[]) => {
            await tick();
            const found = structuredClone(Object.fromEntries(keys.map((k) => [k, this.storage[k]])));
            await tick();
            return found;
          },
          set: async (items: Record<string, unknown>) => {
            await tick();
            Object.assign(this.storage, structuredClone(items));
            await tick();
          },
        },
      },
      tabs: {
        query: async () => (this.page ? [{ id: 1, url: DEFAULT_CLASHFREE_URL }] : []),
        // Bringing a tab to the front takes a while, so its app can start and ask for the sync first
        update: () => ticks(8),
        create: async () => this.openPage(),
        sendMessage: async (_id: number, message: Message) => {
          await tick();
          if (!this.page) throw new Error('Could not establish connection. Receiving end does not exist.');
          for (const l of this.page.runtimeListeners) l(structuredClone(message), {}, () => {});
        },
      },
      windows: { update: async () => {} },
    };
    new Function('chrome', BACKGROUND)(chrome);
  }

  /** Opens ClashFree, or reloads it if it is already open */
  openPage(): Page {
    this.page = new Page(this);
    if (this.appLoads) this.page.startApp();
    return this.page;
  }

  async send(message: Message): Promise<unknown> {
    await tick();
    return new Promise((resolve) => {
      for (const l of this.backgroundListeners) l(structuredClone(message), {}, (res) => setImmediate(resolve, res));
    });
  }

  /** The student captures one UnitReg page holding this course, ready to be sent with FINISH_SYNC */
  async capture(code: string): Promise<void> {
    const html = `<div id="overviewSector"><table><tr><th>No</th><th>Type</th><th>Group</th><th>Mode</th><th>Size</th><th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th></tr>
      <tr><td colspan=10>${code} - NAME [3.00]</td></tr>
      <tr><td>1</td><td>L</td><td>1</td><td>F2F</td><td>9</td><td>Mon</td><td>10:00 AM - 12:00 PM</td><td>2</td><td>1-14</td><td>KB1</td></tr></table></div>`;
    await this.send({ type: 'RECORD_PAGE_HTML', pageNumber: 1, html });
    // Syncs are told apart by their timestamp, and no student finishes two in the same millisecond
    await new Promise((resolve) => setTimeout(resolve, 2));
  }

  async sync(code: string): Promise<void> {
    await this.capture(code);
    await this.send({ type: 'FINISH_SYNC' });
    await settle();
  }

  async reload(): Promise<void> {
    this.openPage();
    await settle();
  }
}
