import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { formatWeekMask, isReadableWeekText, parseWeekNumber } from '../bitmask.js';
import { DEFAULT_DEMO_SELECTED_CODES, UTAR_DEMO_COURSES } from '../demo/utarDemoData.js';
import { layoutLanes } from '../layout/lanes.js';
import { buildManualCourse } from '../parsers/adapters.js';
import { extractCoursesFromStructureText } from '../parsers/structureExtractor.js';
import { parseUtarHtml } from '../parsers/utarHtmlParser.js';
import { buildIcsQrUrl, decodeTokenToFriendTimetable, parseShareHash } from '../share/urlCodec.js';
import { explainClashes } from '../solver/clashExplainer.js';
import { findClosestPlanIndex } from '../solver/closestPlan.js';
import { DEFAULT_WEIGHTS } from '../solver/scorer.js';
import { solveTimetables } from '../solver/solver.js';
import { slotOptionsClash } from '../bitmask.js';
import type { ComponentType, Course, DayIndex, SlotOption, SolverConstraints } from '../types.js';

const DEMO = UTAR_DEMO_COURSES.filter((c) => DEFAULT_DEMO_SELECTED_CODES.includes(c.code));
const NONE: SolverConstraints = { blockedCells: [], pinnedSlots: {}, fullSlots: [] };

/** Deterministic UTAR-sized course load: `n` courses, each with lecture + `groups` tutorials + practicals */
function syntheticCourses(seed: number, n: number, groups: number): Course[] {
  let a = seed;
  const rand = (lo: number, hi: number): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return lo + Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hi - lo + 1));
  };
  return Array.from({ length: n }, (_, c) => {
    const code = `UECS${1003 + c * 10}`;
    const spec: Array<[ComponentType, number, number]> = [['L', 2, 4], ['T', groups, 2], ['P', groups, 4]];
    return {
      code,
      name: code,
      creditHours: 3,
      source: 'demo' as const,
      components: spec.map(([type, count, len]) => ({
        id: `${code}:${type}`,
        courseCode: code,
        courseName: code,
        type,
        options: Array.from({ length: count }, (_, g): SlotOption => {
          const startSlot = rand(1, 10) * 2;
          return {
            id: `${code}:${type}:${type}${g + 1}#${g + 1}`,
            courseCode: code,
            courseName: code,
            componentId: `${code}:${type}`,
            type,
            group: `${type}${g + 1}`,
            slotNumber: String(g + 1),
            mode: 'physical',
            meetings: [{ day: rand(0, 4) as DayIndex, startSlot, endSlot: startSlot + len, weekMask: 0x3fff, weeksLabel: 'W1–14', room: 'KB' }],
          };
        }),
      })),
    };
  });
}

describe('week text', () => {
  it.each(['1 - 14', '1–14', 'W1-W14', 'Week 1 to 14', 'Weeks 1 - 14'])('reads "%s" as W1–14', (raw) => {
    expect(parseWeekNumber(raw).weekMask).toBe(0x3fff);
  });
  it('reads ranges with spaces, bare Odd/Even, and flags nonsense', () => {
    expect(formatWeekMask(parseWeekNumber('1 - 3, 6, 8 – 10').weekMask)).toBe('W1–3,6,8–10');
    expect(parseWeekNumber('1-14 (odd)').weekMask).toBe(0x1555);
    expect(parseWeekNumber('Even').weekMask).toBe(0x2aaa);
    expect(isReadableWeekText('abc')).toBe(false);
    expect(isReadableWeekText('99')).toBe(false);
  });
  it('rejects unreadable weeks in the manual builder instead of assuming all 14', () => {
    const base = { type: 'L', group: 'L1', slotNumber: '1', mode: 'physical', day: 0, startTime: '09:00', endTime: '11:00', room: '' } as const;
    expect(buildManualCourse({ code: 'X1', name: 'X', creditHours: 3, slots: [{ ...base, weeks: 'abc' }] }).error).toMatch(/weeks/);
    expect(buildManualCourse({ code: 'X1', name: 'X', creditHours: 3, slots: [{ ...base, weeks: '' }] }).error).toBeUndefined();
  });
});

describe('large course loads', () => {
  const big = syntheticCourses(7, 6, 10);

  it('returns valid, unique, ranked plans at least as good as a 4x larger plain search', () => {
    const fast = solveTimetables(big, NONE);
    expect(fast.stats.truncated).toBe(true);
    expect(new Set(fast.timetables.map((t) => t.shapeKey)).size).toBe(fast.timetables.length);
    for (const [i, tt] of fast.timetables.entries()) {
      if (i > 0) expect(tt.score.total).toBeLessThanOrEqual(fast.timetables[i - 1]!.score.total);
      expect(tt.slots).toHaveLength(18);
      for (let a = 0; a < tt.slots.length; a++) {
        for (let b = a + 1; b < tt.slots.length; b++) expect(slotOptionsClash(tt.slots[a]!, tt.slots[b]!)).toBe(false);
      }
    }
    const deep = solveTimetables(big, { ...NONE, maxNodes: 1_000_000, probeOnly: true });
    expect(fast.timetables[0]!.score.total).toBeGreaterThanOrEqual(deep.timetables[0]!.score.total);
  });

  it('never reports 0 plans just because the search budget ran out', () => {
    const tiny = solveTimetables(big, { ...NONE, maxNodes: 5 });
    expect(tiny.stats.truncated).toBe(true);
    expect(tiny.timetables.length).toBeGreaterThan(0);
  });
});

describe('closest plan & clash fixes', () => {
  const plans = solveTimetables(DEMO, NONE, DEFAULT_WEIGHTS).timetables;

  it('keeps the same timetable when one of its slots is pinned', () => {
    const current = plans[7]!;
    const slot = current.slots[0]!;
    const after = solveTimetables(DEMO, { ...NONE, pinnedSlots: { [slot.componentId]: slot.id } }).timetables;
    expect(after[findClosestPlanIndex(after, current.shapeKey)]!.shapeKey).toBe(current.shapeKey);
  });

  it('changes as few classes as possible when a slot fills up', () => {
    const current = plans[7]!;
    const full = current.equivalentGroups[current.slots[0]!.componentId]!.map((o) => o.id);
    const after = solveTimetables(DEMO, { ...NONE, fullSlots: full }).timetables;
    const shared = (key: string) => key.split('|').filter((t) => current.shapeKey.includes(t)).length;
    const picked = shared(after[findClosestPlanIndex(after, current.shapeKey)]!.shapeKey);
    expect(picked).toBe(Math.max(...after.map((t) => shared(t.shapeKey))));
  });

  it('offers to lift "No Physical Classes" days', () => {
    const c = { ...NONE, onlineOnlyDays: [0, 1, 2, 3, 4] as DayIndex[] };
    expect(solveTimetables(DEMO, c).timetables).toHaveLength(0);
    const single = DEMO.filter((d) => d.code === 'UCCD2044');
    const kinds = ([0, 1, 2, 3, 4] as DayIndex[]).flatMap((day) =>
      explainClashes(single, { ...NONE, onlineOnlyDays: [day] }).suggestions.map((s) => s.kind)
    );
    expect(kinds).toContain('allow-day');
  });

  it('never suggests giving up a registered slot or its course', () => {
    const plan = plans[0]!;
    const pinnedSlots = Object.fromEntries(plan.slots.map((s) => [s.componentId, s.id]));
    const [registered, victim] = [plan.slots[0]!, plan.slots[1]!];
    const c: SolverConstraints = {
      ...NONE,
      pinnedSlots,
      fullSlots: [victim.id],
      registeredComponents: [registered.componentId],
    };
    const { suggestions } = explainClashes(DEMO, c);
    expect(suggestions.length).toBeGreaterThan(0);
    for (const s of suggestions) {
      expect(s.payload.pinnedComponentToUnpin).not.toBe(registered.componentId);
      expect(s.payload.pinnedComponentsToUnpin ?? []).not.toContain(registered.componentId);
      expect(s.payload.courseCodeToDrop).not.toBe(registered.courseCode);
    }
  });
});

describe('lane layout', () => {
  it('never lets chained overlaps cover each other', () => {
    const blocks = [
      { startSlot: 2, endSlot: 6 },
      { startSlot: 4, endSlot: 8 },
      { startSlot: 6, endSlot: 10 },
      { startSlot: 12, endSlot: 14 },
    ];
    const placed = layoutLanes(blocks, (b) => b);
    expect(placed.map((p) => [p.laneIdx, p.laneCount])).toEqual([[0, 2], [1, 2], [0, 2], [0, 1]]);
  });
});

describe('untrusted share links', () => {
  const token = (s: unknown): string =>
    Buffer.from(deflateSync(strToU8(JSON.stringify({ v: 1, s })))).toString('base64url');
  const good = ['UECS1013', 'Name', 'L', 'L1', '1', 0, [[0, 2, 6, 0x3fff, 'KB']]];

  it('accepts a valid link and rejects out-of-range data that would break the grid', () => {
    expect(decodeTokenToFriendTimetable(token([good])).friend).not.toBeNull();
    for (const meeting of [[9, 2, 6, 1, ''], [0, 6, 2, 1, ''], [0, 2, 99, 1, ''], [0, 2, 6, 0, ''], ['0', 2, 6, 1, ''], null]) {
      const bad = [...good.slice(0, 6), [meeting]];
      expect(decodeTokenToFriendTimetable(token([bad])).friend).toBeNull();
    }
  });

  it('carries the skip-holidays choice through the QR link', () => {
    const plan = solveTimetables(DEMO, NONE).timetables[0]!;
    expect(parseShareHash(buildIcsQrUrl('https://x.test/', plan, '2027-01-25', undefined, true)).skipHolidays).toBe(true);
    expect(parseShareHash(buildIcsQrUrl('https://x.test/', plan, '2027-01-25')).skipHolidays).toBe(false);
  });
});

describe('programme structure matching', () => {
  it('never repairs a real but unoffered code into a different course', () => {
    const res = extractCoursesFromStructureText('UECS2083 Some Other Subject', UTAR_DEMO_COURSES);
    expect(res.matches).toMatchObject([{ code: 'UECS2083', confidence: 'not-offered' }]);
  });
  it('joins codes split by PDF text runs and keeps years apart', () => {
    const res = extractCoursesFromStructureText(
      'Year 1\nTrimester 1\nUCCD 2044 OOP\nYear 2\nTrimester 1\nUECS 2053 DSA',
      UTAR_DEMO_COURSES
    );
    expect(res.matches.map((m) => [m.code, m.semesterHint])).toEqual([
      ['UCCD2044', 'Year 1 Trimester 1'],
      ['UECS2053', 'Year 2 Trimester 1'],
    ]);
  });
});

describe('UnitReg HTML edge cases', () => {
  const page = (rows: string): string =>
    `<div id="overviewSector"><table><tr><th>No</th><th>Type</th><th>Group</th><th>Mode</th><th>Size</th><th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th></tr>${rows}</table></div>`;
  const row = (no: number, day = 'Mon', time = '10:00 AM - 12:00 PM', week = '1-14'): string =>
    `<tr><td>${no}</td><td>L</td><td>1</td><td>F2F</td><td>40</td><td>${day}</td><td>${time}</td><td>2</td><td>${week}</td><td>KB1</td></tr>`;

  it('reads headers with trailing remarks, so rows are not filed under the previous subject', () => {
    const res = parseUtarHtml(
      page(`<tr><td colspan=10>UECS1013 - FIRST [3.00]</td></tr>${row(1)}<tr><td colspan=10>UECS2453 - SECOND [3.00] (Faculty quota)</td></tr>${row(2)}`)
    );
    expect(res.courses.map((c) => [c.code, c.name, c.components[0]!.options.length])).toEqual([
      ['UECS1013', 'FIRST', 1],
      ['UECS2453', 'SECOND', 1],
    ]);
  });

  it('warns about slots without a day and weeks it cannot read', () => {
    const res = parseUtarHtml(page(`<tr><td colspan=10>UECS1013 - FIRST [3.00]</td></tr>${row(1, '-', '-')}${row(2, 'Tue', '10:00 AM - 12:00 PM', 'TBA')}`));
    expect(res.warnings).toHaveLength(2);
    expect(res.courses[0]!.components[0]!.options).toHaveLength(1);
  });
});
