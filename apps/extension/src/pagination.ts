import { MAX_UNITREG_PAGES } from './protocol.js';

/**
 * Extracts all referenced page numbers from UnitReg HTML pagination links/dropdowns:
 * - changePage('2') / changePage(2)
 * - reqCPage=2 query links
 * - <select name="reqCPage"><option value="2">...
 */
export function detectReferencedPages(html: string): number[] {
  const pages = new Set<number>([1]);

  const patterns = [
    /changePage\s*\(\s*['"]?(\d{1,2})['"]?\s*\)/gi,
    /reqCPage\s*=\s*['"]?(\d{1,2})['"]?/gi,
  ];

  for (const regex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const n = parseInt(m[1]!, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= MAX_UNITREG_PAGES) {
        pages.add(n);
      }
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}

/**
 * Checks whether a UnitReg masterSchedule.jsp page references `currentPage + 1`.
 */
export function hasNextUnitRegPage(html: string, currentPage: number): boolean {
  const nextPage = currentPage + 1;
  if (nextPage > MAX_UNITREG_PAGES) return false;
  const pages = detectReferencedPages(html);
  return pages.includes(nextPage) || pages.some((p) => p > currentPage);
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
  const hasOverview = /id\s*=\s*["']?overviewSector["']?/i.test(html);
  const text = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const hasScheduleTable =
    hasOverview ||
    (/<table\b/i.test(html) &&
      text.includes('day') &&
      text.includes('time') &&
      (text.includes('week') || text.includes('room') || text.includes('group')));

  if (hasScheduleTable) {
    return null;
  }

  return 'No course timetable table detected on this page yet.';
}

/**
 * Extracts #overviewSector HTML slice from a raw HTML string (falls back to full string).
 */
export function extractOverviewHtml(html: string): string {
  const idx = html.search(/id\s*=\s*["']?overviewSector["']?/i);
  if (idx >= 0) {
    return html.slice(Math.max(0, idx - 20));
  }
  return html;
}

/**
 * Builds a same-origin fetch Request description for a given UnitReg page number
 * by reading UTAR's `form[name="frmRefresh"]` (or any form containing `reqCPage`).
 */
export function buildUnitRegPageRequest(
  doc: Document,
  baseUrl: string,
  targetPage: number
): { url: string; method: 'GET' | 'POST'; body?: URLSearchParams; form: HTMLFormElement | null } {
  const form =
    (doc.forms.namedItem('frmRefresh') as HTMLFormElement | null) ??
    doc.querySelector<HTMLInputElement>('input[name="reqCPage"], select[name="reqCPage"]')?.closest('form') ??
    null;

  const params = new URLSearchParams();
  let method: 'GET' | 'POST' = 'GET';
  let actionUrl = new URL(baseUrl);

  if (form) {
    method = (form.getAttribute('method') || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
    const rawAction = form.getAttribute('action');
    if (rawAction) {
      actionUrl = new URL(rawAction, baseUrl);
    }

    const inputs = Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[name], select[name]'));
    for (const inp of inputs) {
      const name = inp.name;
      if (!name) continue;
      if (name === 'reqCPage') {
        params.set(name, String(targetPage));
      } else {
        params.set(name, inp.value ?? '');
      }
    }
  }

  if (!params.has('reqCPage')) {
    params.set('reqCPage', String(targetPage));
  }

  if (method === 'GET') {
    actionUrl.search = params.toString();
    return { url: actionUrl.toString(), method: 'GET', form };
  }

  return { url: actionUrl.toString(), method: 'POST', body: params, form };
}

/**
 * Submits UTAR's frmRefresh form natively (bypasses MV3 javascript: URL restrictions).
 */
export function submitUnitRegPageForm(doc: Document, targetPage: number): boolean {
  const form =
    (doc.forms.namedItem('frmRefresh') as HTMLFormElement | null) ??
    doc.querySelector<HTMLInputElement>('input[name="reqCPage"], select[name="reqCPage"]')?.closest('form') ??
    null;

  if (!form) return false;
  const pageInput = form.querySelector<HTMLInputElement | HTMLSelectElement>('[name="reqCPage"]');
  if (pageInput) {
    pageInput.value = String(targetPage);
  }
  form.submit();
  return true;
}
