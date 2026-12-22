import { describe, expect, it } from 'vitest';
import { addPastedPage, summarizePastedPages, type PastedClipboard } from '../utils/timetablePaste';

interface Row {
  code: string;
  slot: number;
  time?: string;
}

/** A UnitReg results page as the browser puts it on the clipboard, with its page links. */
function page(rows: Row[], pageLinks: number[] = []): PastedClipboard {
  const body = rows
    .map(
      ({ code, slot, time = '10:00 AM - 12:00 PM' }) =>
        `<tr><td colspan="11">${code} - COURSE ${code} [3.00]</td></tr>
         <tr id="row${slot}"><td>${slot}</td><td>L</td><td>${slot}</td><td>F2F</td><td>40</td><td>Mon</td><td>${time}</td><td>2.0</td><td>1-14</td><td>KB1</td><td></td></tr>`
    )
    .join('');
  const links = pageLinks.map((n) => `<a href="javascript:changePage('${n}')">${n}</a>`).join('');
  return {
    html: `<meta charset="utf-8"><div id="overviewSector"><table><tr><th>No</th><th>Type</th><th>Group</th><th>Mode</th><th>Size</th><th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th><th>Remark</th></tr>${body}</table></div>${links}`,
    text: rows.map((r) => `${r.code} - COURSE ${r.code} [3.00]`).join('\n'),
  };
}

function paste(...clips: PastedClipboard[]): string[] {
  let pages: string[] = [];
  for (const clip of clips) {
    const res = addPastedPage(pages, clip);
    if (res.status === 'rejected') throw new Error(res.reason);
    pages = res.pages;
  }
  return pages;
}
const codes = (pages: string[]) => summarizePastedPages(pages).courses.map((c) => c.code);

describe('pasting a copied UnitReg page', () => {
  it('reads the table from the rich clipboard copy', () => {
    expect(codes(paste(page([{ code: 'UECS1001', slot: 1 }, { code: 'UECS1002', slot: 2 }])))).toEqual(['UECS1001', 'UECS1002']);
  });

  it('still accepts page source copied as plain text', () => {
    expect(codes(paste({ html: '', text: page([{ code: 'UECS1001', slot: 1 }]).html }))).toEqual(['UECS1001']);
  });

  it('collects several pages', () => {
    expect(codes(paste(page([{ code: 'UECS1001', slot: 1 }]), page([{ code: 'UECS1002', slot: 2 }])))).toEqual(['UECS1001', 'UECS1002']);
  });

  it('keeps both halves of a course that continues on the next page', () => {
    const pages = paste(page([{ code: 'UECS1001', slot: 1 }]), page([{ code: 'UECS1001', slot: 2 }]));
    expect(summarizePastedPages(pages).courses[0]!.components[0]!.options).toHaveLength(2);
  });

  it('replaces a page pasted twice, so an updated time does not become a second meeting', () => {
    const first = paste(page([{ code: 'UECS1001', slot: 1 }]));
    const res = addPastedPage(first, page([{ code: 'UECS1001', slot: 1, time: '02:00 PM - 04:00 PM' }]));
    expect(res.status).toBe('replaced');
    const [course] = summarizePastedPages(res.status === 'rejected' ? [] : res.pages).courses;
    expect(course!.components[0]!.options[0]!.meetings).toHaveLength(1);
    expect(course!.components[0]!.options[0]!.meetings[0]!.startSlot).toBe(14);
  });

  it('reports how many pages the list has', () => {
    expect(summarizePastedPages(paste(page([{ code: 'UECS1001', slot: 1 }], [2, 3]))).totalPages).toBe(3);
    expect(summarizePastedPages(paste(page([{ code: 'UECS1001', slot: 1 }]))).totalPages).toBe(1);
  });
});

describe('a paste that cannot be used', () => {
  it('says when only the words came through', () => {
    expect(addPastedPage([], { html: '', text: 'UECS1001 - COURSE [3.00]\n1 L 1 F2F Mon' })).toEqual({ status: 'rejected', reason: 'text-only' });
  });
  it('says when it is another page', () => {
    expect(addPastedPage([], { html: '<p>Welcome</p>', text: 'Welcome' })).toEqual({ status: 'rejected', reason: 'not-timetable' });
  });
  it('says when nothing readable was copied, such as a picture', () => {
    expect(addPastedPage([], { html: '', text: ' ' })).toEqual({ status: 'rejected', reason: 'empty' });
  });
});
