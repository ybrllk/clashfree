import { detectReferencedPages, parseUtarHtmlPages, type Course } from '@clashfree/core';

/** What the browser hands over on paste. Copied tables only survive in the `html` part. */
export interface PastedClipboard {
  html: string;
  text: string;
}

export type PasteRejection =
  /** Nothing readable, e.g. a picture or a file */
  | 'empty'
  /** Course codes arrived, but without the table they were in */
  | 'text-only'
  /** Some other page */
  | 'not-timetable';

export type PasteResult =
  | { status: 'added' | 'replaced'; pages: string[] }
  | { status: 'rejected'; reason: PasteRejection };

const COURSE_CODE = /\b[A-Z]{2,5}\d{3,5}[A-Z]?\b/;

const slotIds = (page: string): string[] =>
  parseUtarHtmlPages([page]).courses.flatMap((c) => c.components.flatMap((g) => g.options.map((o) => o.id)));

/** Adds one pasted UnitReg page to the pages collected so far. Everything stays in this browser. */
export function addPastedPage(pages: readonly string[], clip: PastedClipboard): PasteResult {
  // The plain-text part only helps when it is the page's source code
  const candidates = [clip.html, clip.text].map((page) => ({ page, ids: slotIds(page) }));
  const found = candidates.find((c) => c.ids.length > 0);
  if (!found) {
    if (!clip.html.trim() && !clip.text.trim()) return { status: 'rejected', reason: 'empty' };
    const textOnly = !/<table\b/i.test(clip.html) && COURSE_CODE.test(clip.text);
    return { status: 'rejected', reason: textOnly ? 'text-only' : 'not-timetable' };
  }

  // Sharing a slot means it is the same page again: the newer copy wins. Sharing only a course
  // code does not, because a long course can continue on the next page.
  const incoming = new Set(found.ids);
  const others = pages.filter((p) => !slotIds(p).some((id) => incoming.has(id)));
  return { status: others.length < pages.length ? 'replaced' : 'added', pages: [...others, found.page] };
}

export function summarizePastedPages(pages: readonly string[]): {
  courses: Course[];
  warnings: string[];
  /** Pages in the newest result list, as far as its page links show. 1 when there are no links. */
  totalPages: number;
} {
  const { courses, warnings } = parseUtarHtmlPages([...pages]);
  const newest = pages[pages.length - 1];
  return { courses, warnings, totalPages: newest ? Math.max(...detectReferencedPages(newest)) : 0 };
}
