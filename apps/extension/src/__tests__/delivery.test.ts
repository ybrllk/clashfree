import type { ExtensionSyncPayload } from '@clashfree/core';
import { describe, expect, it } from 'vitest';
import { FakeBrowser, settle, ticks } from './fakeBrowser.js';

describe('sync delivery to the ClashFree app', () => {
  it('survives a new tab whose app fails to load, then applies exactly once', async () => {
    const browser = new FakeBrowser();
    browser.appLoads = false;
    await browser.sync('UECS1013');
    await browser.reload(); // still broken
    expect(browser.applied).toEqual([]);

    browser.appLoads = true;
    await browser.reload();
    expect(browser.applied).toEqual(['UECS1013']);
    await browser.reload();
    expect(browser.applied).toEqual(['UECS1013']);
  });

  it('survives a push to an open tab whose app failed to load, then applies exactly once', async () => {
    const browser = new FakeBrowser();
    browser.appLoads = false;
    browser.openPage();
    await browser.sync('UECS1013');
    expect(browser.applied).toEqual([]);

    browser.appLoads = true;
    await browser.reload();
    await browser.reload();
    expect(browser.applied).toEqual(['UECS1013']);
  });

  it('pushes straight to a running app and does not replay the sync on reload', async () => {
    const browser = new FakeBrowser();
    await browser.reload();
    await browser.sync('UECS1013');
    expect(browser.applied).toEqual(['UECS1013']);
    await browser.reload();
    expect(browser.applied).toEqual(['UECS1013']);
  });

  it('delivers every sync made while the same tab stays open', async () => {
    const browser = new FakeBrowser();
    await browser.reload();
    await browser.sync('UECS1013');
    await browser.sync('UECS2453');
    await browser.reload();
    expect(browser.applied).toEqual(['UECS1013', 'UECS2453']);
  });

  it('applies once whenever the app starts relative to a live push', async () => {
    for (let delay = 0; delay < 25; delay++) {
      const browser = new FakeBrowser();
      browser.appLoads = false;
      const page = browser.openPage();
      await browser.capture('UECS1013');
      const sent = browser.send({ type: 'FINISH_SYNC' });
      await ticks(delay);
      page.startApp();
      await sent;
      await settle();
      browser.appLoads = true;
      await browser.reload();
      expect(browser.applied, `app started ${delay} ticks into the push`).toEqual(['UECS1013']);
    }
  });

  it('never applies an older stored sync after a newer pushed one', async () => {
    for (let delay = 0; delay < 25; delay++) {
      const browser = new FakeBrowser();
      browser.appLoads = false;
      const page = browser.openPage();
      await browser.sync('UECS1013');
      await browser.capture('UECS2453');
      const sent = browser.send({ type: 'FINISH_SYNC' });
      await ticks(delay);
      page.startApp();
      await sent;
      await settle();
      browser.appLoads = true;
      await browser.reload();
      // The older one may arrive first if the app was quick, but the newer one is last and only once
      const label = `app started ${delay} ticks into the newer sync`;
      expect(browser.applied.at(-1), label).toBe('UECS2453');
      expect(new Set(browser.applied).size, label).toBe(browser.applied.length);
    }
  });

  it('keeps a newer sync when the confirmation of an older one arrives late', async () => {
    // Negative: the confirmation is sent first. Positive: the newer sync is sent first.
    for (let offset = -10; offset < 25; offset++) {
      const browser = new FakeBrowser();
      browser.appLoads = false;
      await browser.sync('UECS1013');
      const older = browser.storage.pendingPayload as ExtensionSyncPayload;
      await browser.capture('UECS2453');

      const finish = ticks(-offset).then(() => browser.send({ type: 'FINISH_SYNC' }));
      const confirm = ticks(offset).then(() =>
        browser.send({ type: 'CONFIRM_PAYLOAD_DELIVERED', verifiedAt: older.verifiedAt })
      );
      await Promise.all([finish, confirm]);
      await settle();

      browser.appLoads = true;
      await browser.reload();
      expect(browser.applied, `confirmation offset ${offset}`).toEqual(['UECS2453']);
    }
  });
});
