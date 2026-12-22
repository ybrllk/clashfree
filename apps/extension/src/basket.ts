import { parseUtarHtmlPages } from '@clashfree/core';
import { DEFAULT_CLASHFREE_URL, RETIRED_CLASHFREE_URLS } from './protocol.js';

/**
 * Adds one captured UnitReg page to the basket and returns the new basket.
 *
 * Normally a page replaces the earlier capture with the same page number (a refresh). But UnitReg
 * does not always report its page number, and then every page claims to be page 1. If the two
 * captures share no course at all they are different pages, so both are kept.
 */
export function addPageToBasket(pages: readonly (string | null | undefined)[], pageNumber: number, html: string): string[] {
  // chrome.storage turns the holes of a sparse array into null, so normalize to ''
  const next = Array.from(pages, (p) => p ?? '');
  const idx = Math.max(0, pageNumber - 1);
  while (next.length <= idx) next.push('');

  const codesOf = (page: string): string[] => (page ? parseUtarHtmlPages([page]).courses.map((c) => c.code) : []);
  const incoming = codesOf(html);
  const matches = (page: string): boolean => {
    const codes = new Set(codesOf(page));
    return incoming.some((c) => codes.has(c));
  };

  const current = next[idx]!;
  if (!current || codesOf(current).length === 0 || matches(current)) {
    next[idx] = html;
    return next;
  }
  if (incoming.length === 0) return next;
  const sameElsewhere = next.findIndex((p) => p !== '' && matches(p));
  if (sameElsewhere >= 0) next[sameElsewhere] = html;
  else next.push(html);
  return next;
}

/** Moves settings saved by older versions off addresses that no longer host the app. */
export function resolveTargetUrl(saved: string | undefined): string {
  const url = saved?.trim();
  if (!url || RETIRED_CLASHFREE_URLS.some((old) => url.startsWith(old))) return DEFAULT_CLASHFREE_URL;
  return url;
}
