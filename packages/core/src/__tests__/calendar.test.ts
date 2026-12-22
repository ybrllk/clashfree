import { describe, expect, it } from 'vitest';
import { parseWeekNumber } from '../bitmask.js';
import { DEFAULT_TRIMESTER, addDaysIso, findTrimesterPreset, toWeekMonday } from '../calendar/trimesters.js';
import { findHolidayClasses, generateIcsCalendar } from '../exporters/icsExporter.js';
import type { DayIndex, FriendSlotSummary } from '../types.js';

function slot(group: string, day: DayIndex, weeks: string, startSlot = 2, endSlot = 6): FriendSlotSummary {
  const { weekMask, weeksLabel } = parseWeekNumber(weeks);
  return {
    courseCode: 'UECS1013',
    courseName: 'Test Course',
    type: 'L',
    group,
    slotNumber: '1',
    mode: 'physical',
    meetings: [{ day, startSlot, endSlot, weekMask, weeksLabel, room: 'KB213' }],
  };
}

/** Expands DTSTART + RRULE − EXDATE exactly as a calendar app would. */
function expand(ics: string): string[] {
  const text = ics.replace(/\r\n /g, '');
  const start = text.match(/DTSTART;TZID=[^:]+:(\d{8}T\d{6})/)![1]!;
  const rule = text.match(/RRULE:FREQ=WEEKLY;INTERVAL=(\d+);COUNT=(\d+)/);
  const ex = new Set((text.match(/EXDATE;TZID=[^:]+:(.+)/)?.[1] ?? '').trim().split(','));
  const iso = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`;
  const out: string[] = [];
  for (let i = 0; i < Number(rule?.[2] ?? 1); i++) {
    const date = addDaysIso(iso, i * 7 * Number(rule?.[1] ?? 1));
    if (!ex.has(`${date.replace(/-/g, '')}${start.slice(8)}`)) out.push(date);
  }
  return out;
}

const W1 = DEFAULT_TRIMESTER.week1Monday;

describe('academic calendar & .ics recurrence', () => {
  it('starts UTAR Jan 2027 on Monday 25 January, with the preset spanning 14 teaching weeks', () => {
    expect(W1).toBe('2027-01-25');
    expect(toWeekMonday(W1)).toBe(W1);
    expect(addDaysIso(W1, 14 * 7 - 1)).toBe(DEFAULT_TRIMESTER.teachingEnd);
    expect(DEFAULT_TRIMESTER.examStart).toBe(addDaysIso(DEFAULT_TRIMESTER.teachingEnd, 1));
  });

  it('snaps any day of Week 1 to its Monday and rejects invalid dates', () => {
    expect(toWeekMonday('2027-01-27')).toBe('2027-01-25');
    expect(toWeekMonday('2027-01-31')).toBe('2027-01-25');
    expect(toWeekMonday('')).toBeNull();
    expect(toWeekMonday('2027-02-31')).toBeNull();
    expect(findTrimesterPreset('2027-01-26')?.id).toBe('utar-202701');
    expect(() => generateIcsCalendar({ slots: [slot('L1', 0, '1-14')] }, '')).toThrow(/Week 1/);
  });

  it.each([
    ['1-14', 14],
    ['1,3,5,7,9,11,13', 7],
    ['5,9', 2],
    ['1-6,8-14', 13],
    ['7', 1],
  ])('expands weeks %s to exactly the right dates', (weeks, count) => {
    const dates = expand(generateIcsCalendar({ slots: [slot('L1', 3, weeks)] }, W1));
    const { weekMask } = parseWeekNumber(weeks);
    const expected = Array.from({ length: 16 }, (_, i) => i)
      .filter((i) => weekMask & (1 << i))
      .map((i) => addDaysIso(W1, i * 7 + 3));
    expect(dates).toEqual(expected);
    expect(dates).toHaveLength(count);
  });

  it('leaves out public holidays, including when the first class falls on one', () => {
    const excludeDates = DEFAULT_TRIMESTER.holidays.map((h) => h.date);
    const wed = expand(generateIcsCalendar({ slots: [slot('L1', 2, '1-14')] }, W1, 'x', { excludeDates }));
    expect(wed).toHaveLength(12);
    expect(wed).not.toContain('2027-02-24');
    expect(wed).not.toContain('2027-03-10');

    // Week 3 Monday is 8 Feb (holiday): the event must begin in Week 4 instead
    const mon = expand(generateIcsCalendar({ slots: [slot('L1', 0, '3-5')] }, W1, 'x', { excludeDates }));
    expect(mon).toEqual(['2027-02-15', '2027-02-22']);
  });

  it('counts the classes that land on each holiday', () => {
    const hits = findHolidayClasses(
      { slots: [slot('L1', 0, '1-14'), slot('L2', 2, '1-14'), slot('L3', 2, '1-14', 8, 10)] },
      W1,
      DEFAULT_TRIMESTER.holidays
    );
    expect(hits.map((h) => [h.holiday.date, h.dayName, h.classCount])).toEqual([
      ['2027-02-08', 'Mon', 1],
      ['2027-02-24', 'Wed', 2],
      ['2027-03-10', 'Wed', 2],
    ]);
  });

  it('pins times to Malaysia, folds long lines and keeps UIDs unique per trimester', () => {
    const long = { ...slot('L1', 0, '1-14'), courseName: 'Pengajian — 高级 '.repeat(12) };
    const ics = generateIcsCalendar({ slots: [long] }, W1);
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('DTSTART;TZID=Asia/Kuala_Lumpur:20270125T080000');
    const encoder = new TextEncoder();
    for (const line of ics.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    const uid = (s: string) => s.match(/UID:.+/)![0];
    expect(uid(ics)).toBe(uid(generateIcsCalendar({ slots: [long] }, W1)));
    expect(uid(ics)).not.toBe(uid(generateIcsCalendar({ slots: [long] }, '2027-06-07')));
  });
});
