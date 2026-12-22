import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addPageToBasket, resolveTargetUrl } from '../basket.js';
import { DEFAULT_CLASHFREE_URL } from '../protocol.js';

const page = (code: string, room = 'KB1'): string =>
  `<div id="overviewSector"><table><tr><th>No</th><th>Type</th><th>Group</th><th>Mode</th><th>Size</th><th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th></tr>
  <tr><td colspan=10>${code} - NAME [3.00]</td></tr>
  <tr><td>1</td><td>L</td><td>1</td><td>F2F</td><td>9</td><td>Mon</td><td>10:00 AM - 12:00 PM</td><td>2</td><td>1-14</td><td>${room}</td></tr></table></div>`;

describe('multi-page capture basket', () => {
  it('replaces a refreshed page and fills later pages', () => {
    let basket = addPageToBasket([], 1, page('UECS1013'));
    basket = addPageToBasket(basket, 3, page('UECS3383'));
    basket = addPageToBasket(basket, 1, page('UECS1013', 'KB2'));
    expect(basket.filter(Boolean)).toHaveLength(2);
    expect(basket[0]).toContain('KB2');
  });

  it('keeps every page when UnitReg reports them all as page 1', () => {
    let basket = addPageToBasket([], 1, page('UECS1013'));
    basket = addPageToBasket(basket, 1, page('UECS2453'));
    basket = addPageToBasket(basket, 1, page('UECS3383'));
    basket = addPageToBasket(basket, 1, page('UECS2453', 'KB9')); // refresh of an earlier one
    expect(basket.filter(Boolean)).toHaveLength(3);
    expect(basket[1]).toContain('KB9');
  });

  it('accepts the null holes chrome.storage creates', () => {
    expect(addPageToBasket([null, page('UECS1013')], 1, page('UECS2453')).filter(Boolean)).toHaveLength(2);
  });
});

describe('extension reaches the live site', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../public/manifest.json', import.meta.url), 'utf8')) as {
    host_permissions: string[];
    content_scripts: Array<{ js: string[]; matches: string[] }>;
  };

  it('runs its bridge on the default ClashFree address and on no wildcard host', () => {
    const bridge = manifest.content_scripts.find((c) => c.js.includes('content-clashfree.js'))!;
    expect(bridge.matches).toContain(`${DEFAULT_CLASHFREE_URL}*`);
    expect(manifest.host_permissions).toContain(`${DEFAULT_CLASHFREE_URL}*`);
    for (const m of [...bridge.matches, ...manifest.host_permissions]) expect(m).not.toMatch(/:\/\/\*/);
  });

  it('moves old saved settings to the live address', () => {
    expect(resolveTargetUrl('https://ybrllk.github.io/clashfree/')).toBe(DEFAULT_CLASHFREE_URL);
    expect(resolveTargetUrl('')).toBe(DEFAULT_CLASHFREE_URL);
    expect(resolveTargetUrl('http://localhost:5173/')).toBe('http://localhost:5173/');
  });
});
