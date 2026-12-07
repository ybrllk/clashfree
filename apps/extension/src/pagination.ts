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
 * Detects whether UnitReg returned a blocked/ineligible page (e.g., AA approval missing
 * or course preview window not yet open) rather than a schedule table.
 */
export function detectUnitRegBlockReason(html: string): string | null {
  const hasOverview = /id\s*=\s*["']overviewSector["']/i.test(html);
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();

  if (text.includes('academic advisor')) {
    return 'UnitReg indicates you have not met your Academic Advisor (AA) yet.';
  }
  if (text.includes('not open') || text.includes('not available') || text.includes('closed')) {
    if (!hasOverview) {
      return 'Course Timetable Preview is not open for your account right now.';
    }
  }
  if (!hasOverview && !(text.includes('day') && text.includes('time') && text.includes('week'))) {
    return 'No course timetable table found on this UnitReg page.';
  }
  return null;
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
