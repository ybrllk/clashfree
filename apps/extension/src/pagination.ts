import { MAX_UNITREG_PAGES } from './protocol.js';

/**
 * Checks whether a UnitReg masterSchedule.jsp page contains a link/handler for `nextPage`
 * matching UTAR's `changePage('2')` or `changePage(2)` convention.
 */
export function hasNextUnitRegPage(html: string, currentPage: number): boolean {
  const nextPage = currentPage + 1;
  if (nextPage > MAX_UNITREG_PAGES) return false;
  const pattern = new RegExp(`changePage\\s*\\(\\s*['"]?${nextPage}['"]?\\s*\\)`, 'i');
  return pattern.test(html);
}

/**
 * Extracts a human-readable trimester label if present in UnitReg HTML (e.g. "202701", "Jan 2027").
 */
export function extractTrimesterLabel(html: string): string | undefined {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  const m = text.match(/(?:Trimester|Session|Intake)\s*[:\-]?\s*([A-Za-z]{3,9}\s+\d{4}|\d{6})/i);
  if (m && m[1]) {
    return `UTAR UnitReg · ${m[1].trim()}`;
  }
  return undefined;
}

/**
 * Checks whether a UnitReg page contains a course schedule table (#overviewSector or Day+Time table).
 * IMPORTANT: Never false-positive on UnitReg navbar links like "Academic Advisor" when a table IS present!
 */
export function detectUnitRegBlockReason(html: string): string | null {
  const hasOverview = /id\s*=\s*["']overviewSector["']/i.test(html);
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const hasScheduleTable =
    hasOverview ||
    (/<table\b/i.test(html) &&
      text.includes('day') &&
      text.includes('time') &&
      (text.includes('week') || text.includes('room') || text.includes('group')));

  // If the schedule table is present, ALWAYS sync!
  if (hasScheduleTable) {
    return null;
  }

  return 'No course timetable table detected on this page yet.';
}

/**
 * Finds the clickable pagination link on the live DOM for `targetPage` without injecting inline JS.
 */
export function findPaginationElement(doc: Document, targetPage: number): HTMLElement | null {
  const candidates = Array.from(doc.querySelectorAll<HTMLElement>('a[onclick], button[onclick], input[onclick]'));
  const pattern = new RegExp(`changePage\\s*\\(\\s*['"]?${targetPage}['"]?\\s*\\)`, 'i');
  for (const el of candidates) {
    const onclick = el.getAttribute('onclick') ?? '';
    if (pattern.test(onclick)) return el;
  }

  // Fallback: href="javascript:changePage('2')"
  const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]'));
  for (const a of links) {
    const href = a.getAttribute('href') ?? '';
    if (pattern.test(href)) return a;
  }
  return null;
}
