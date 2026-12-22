import { describe, expect, it } from 'vitest';
import { formatMeetingTimeRange, gridSpan, meetingsClash, parseTimePeriod } from '../bitmask.js';
import { generateIcsCalendar } from '../exporters/icsExporter.js';
import { teachingDays } from '../days.js';
import { describeComponentId, describeSlotId } from '../labels.js';
import { buildManualCourse } from '../parsers/adapters.js';
import { parseUtarHtml } from '../parsers/utarHtmlParser.js';
import { decodeTokenToFriendTimetable, encodeTimetableToToken } from '../share/urlCodec.js';
import { explainClashes } from '../solver/clashExplainer.js';
import { DEFAULT_WEIGHTS } from '../solver/scorer.js';
import { solveTimetables } from '../solver/solver.js';
import type { Course, DayIndex, Meeting, SolverConstraints } from '../types.js';

const NONE: SolverConstraints = { blockedCells: [], pinnedSlots: {}, fullSlots: [] };

const HEADER =
  '<tr><th>No</th><th>Type</th><th>Group</th><th>Mode</th><th>Size</th><th>Day</th><th>Time</th><th>Hour</th><th>Week</th><th>Room</th><th>Remark</th></tr>';
const subject = (code: string) => `<tr><td colspan="11">${code} - COURSE ${code} [3.00]</td></tr>`;
const klass = (no: number, day: string, time: string) =>
  `<tr id="row${no}"><td>${no}</td><td>L</td><td>1</td><td>F2F</td><td>40</td><td>${day}</td><td>${time}</td><td>2.0</td><td>1-14</td><td>KB1</td><td></td></tr>`;

function course(code: string, slots: Array<[DayIndex, string, string]>): Course {
  return buildManualCourse({
    code,
    name: code,
    creditHours: 3,
    slots: slots.map(([day, startTime, endTime], i) => ({
      type: 'L' as const, group: `L${i + 1}`, slotNumber: String(i + 1), mode: 'physical' as const, day, startTime, endTime, weeks: '1-14', room: 'KB1',
    })),
  }).course!;
}
const meetingOf = (c: Course): Meeting => c.components[0]!.options[0]!.meetings[0]!;

describe('class times off the half-hour grid', () => {
  const odd = course('UECS1001', [[0, '10:15', '11:45']]);
  const late = course('UECS1002', [[1, '20:00', '23:00']]);

  it('shows the real time, not the rounded one', () => {
    expect(formatMeetingTimeRange(meetingOf(odd))).toBe('10:15–11:45');
    expect(formatMeetingTimeRange(meetingOf(late))).toBe('20:00–23:00');
  });

  it('leaves ordinary times as they were', () => {
    expect(parseTimePeriod('10:00 AM - 12:00 PM')).toEqual({ startSlot: 6, endSlot: 10 });
  });

  it('reads them from UnitReg too', () => {
    const res = parseUtarHtml(`<table>${HEADER}${subject('UECS1001')}${klass(1, 'Mon', '10:15 AM - 11:45 AM')}</table>`);
    expect(formatMeetingTimeRange(meetingOf(res.courses[0]!))).toBe('10:15–11:45');
  });

  it('lets one class start the minute another ends', () => {
    const next = course('UECS1003', [[0, '11:45', '13:00']]);
    expect(meetingsClash(meetingOf(odd), meetingOf(next))).toBe(false);
    expect(meetingsClash(meetingOf(odd), meetingOf(course('UECS1004', [[0, '11:30', '13:00']])))).toBe(true);
  });

  it('puts the real time in calendar files, also through a shared link', () => {
    const plan = solveTimetables([odd, late], NONE, DEFAULT_WEIGHTS).timetables[0]!;
    const { friend } = decodeTokenToFriendTimetable(encodeTimetableToToken(plan));
    for (const schedule of [plan, friend!]) {
      const ics = generateIcsCalendar(schedule, '2027-01-25', 'Test');
      expect(ics).toContain('DTSTART;TZID=Asia/Kuala_Lumpur:20270125T101500');
      expect(ics).toContain('DTEND;TZID=Asia/Kuala_Lumpur:20270125T114500');
      expect(ics).toContain('DTEND;TZID=Asia/Kuala_Lumpur:20270126T230000');
    }
  });

  it('draws them where they really are, inside the grid', () => {
    expect(gridSpan(meetingOf(odd))).toEqual({ startSlot: 6.5, endSlot: 9.5 });
    expect(gridSpan(meetingOf(late))).toEqual({ startSlot: 26, endSlot: 30 });
    expect(gridSpan({ startSlot: 6, endSlot: 10 })).toEqual({ startSlot: 6, endSlot: 10 });
  });

  it('does not call a different time a same-time backup', () => {
    const c = course('UECS1005', [[0, '10:00', '12:00'], [0, '10:15', '11:45']]);
    expect(solveTimetables([c], NONE, DEFAULT_WEIGHTS).timetables).toHaveLength(2);
  });
});

describe('a table copied without its heading row', () => {
  it('still reads the courses', () => {
    const res = parseUtarHtml(`<table><tbody>${subject('UECS1001')}${klass(1, 'Mon', '10:00 AM - 12:00 PM')}${subject('UECS1002')}${klass(2, 'Tue', '10:00 AM - 12:00 PM')}</tbody></table>`);
    expect(res.courses.map((c) => c.code)).toEqual(['UECS1001', 'UECS1002']);
    expect(res.warnings).toEqual([]);
  });

  it('says so when the first classes have no course name', () => {
    const res = parseUtarHtml(`<table>${klass(7, 'Mon', '08:00 AM - 10:00 AM')}${subject('UECS1002')}${klass(2, 'Tue', '10:00 AM - 12:00 PM')}</table>`);
    expect(res.courses.map((c) => c.code)).toEqual(['UECS1002']);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('no course name');
  });
});

describe('readable class names', () => {
  it('turns ids into words', () => {
    expect(describeSlotId('MPU3123:L:L1#401')).toBe('MPU3123 Lecture 1');
    expect(describeSlotId('UCCD2044:P:P12#9')).toBe('UCCD2044 Practical 12');
    expect(describeSlotId('ABC1234:T:Group A#1')).toBe('ABC1234 Tutorial Group A');
    expect(describeComponentId('UECS2053:T')).toBe('UECS2053 Tutorial');
  });
});

describe('why nothing fits', () => {
  it('names the two classes and when they overlap', () => {
    const res = explainClashes([course('UECS1001', [[0, '10:00', '12:00']]), course('UECS1002', [[0, '11:00', '13:00']]), course('UECS1003', [[1, '10:00', '12:00']])], NONE);
    expect(res.conflicts).toEqual(['UECS1001 Lecture 1 and UECS1002 Lecture 1 overlap on Mon 11:00–12:00.']);
  });

  it('says when every choice of one hits every choice of another', () => {
    const res = explainClashes([course('UECS1001', [[0, '10:00', '12:00'], [0, '11:00', '13:00']]), course('UECS1002', [[0, '11:00', '12:00']])], NONE);
    expect(res.conflicts).toEqual(['Every UECS1001 Lecture overlaps UECS1002 Lecture 1.']);
  });

  it('does not claim "every" when a filter already removed some choices', () => {
    const a = course('UECS1001', [[0, '10:00', '12:00'], [0, '11:00', '13:00'], [1, '10:00', '12:00']]);
    const full = [a.components[0]!.options[2]!.id];
    const res = explainClashes([a, course('UECS1002', [[0, '11:00', '12:00']])], { ...NONE, fullSlots: full });
    expect(res.conflicts).toEqual(['Every remaining UECS1001 Lecture overlaps UECS1002 Lecture 1.']);
  });

  it('says when each pair fits but not all together', () => {
    const two: Array<[DayIndex, string, string]> = [[0, '10:00', '12:00'], [1, '10:00', '12:00']];
    const res = explainClashes([course('UECS1001', two), course('UECS1002', two), course('UECS1003', two)], NONE);
    expect(res.conflicts).toEqual(['Any two of these classes fit, but not all of them together.']);
  });

  it('stays quiet when a filter already explains it', () => {
    const c = course('UECS1001', [[0, '10:00', '12:00']]);
    expect(explainClashes([c], { ...NONE, fullSlots: [c.components[0]!.options[0]!.id] }).conflicts).toEqual([]);
  });
});

describe('days that can be kept free of campus classes', () => {
  const weekday = course('UECS1001', [[0, '10:00', '12:00']]);
  const saturday = course('UECS1002', [[5, '10:00', '12:00']]);
  it('is Monday to Friday, plus weekend days that have classes', () => {
    expect(teachingDays([weekday])).toEqual([0, 1, 2, 3, 4]);
    expect(teachingDays([weekday, saturday])).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('keeps a weekend day that is already switched on, so it can be switched off', () => {
    expect(teachingDays([weekday], [6])).toEqual([0, 1, 2, 3, 4, 6]);
  });
});
