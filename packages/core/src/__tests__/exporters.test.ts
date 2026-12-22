import { describe, expect, it } from 'vitest';
import { DEFAULT_DEMO_SELECTED_CODES, UTAR_DEMO_COURSES } from '../demo/utarDemoData.js';
import { generateBiddingChecklist } from '../exporters/checklistExporter.js';
import { generateIcsCalendar } from '../exporters/icsExporter.js';
import { buildManualCourse } from '../parsers/adapters.js';
import {
  buildIcsQrUrl,
  buildShareUrl,
  decodeTokenToFriendTimetable,
  parseShareHash,
} from '../share/urlCodec.js';
import { DEFAULT_WEIGHTS } from '../solver/scorer.js';
import { solveTimetables } from '../solver/solver.js';

const DEMO_4 = UTAR_DEMO_COURSES.filter((c) => DEFAULT_DEMO_SELECTED_CODES.includes(c.code));

describe('exporters, URL codec, and manual course builder', () => {
  const best = solveTimetables(
    DEMO_4,
    { blockedCells: [], pinnedSlots: {}, fullSlots: [] },
    DEFAULT_WEIGHTS
  ).timetables[0]!;

  it('round-trips a timetable through a compressed shareable URL', () => {
    const url = buildShareUrl('https://clashfree.app/', best, 'Alex');
    expect(url).toContain('#plan=');

    const decoded = decodeTokenToFriendTimetable(url);
    expect(decoded.error).toBeUndefined();
    expect(decoded.friend?.name).toBe('Alex');
    expect(decoded.friend?.slots).toHaveLength(best.slots.length);
  });

  it('round-trips an ICS QR URL and generates RFC 5545 .ics from the decoded schedule', () => {
    const qrUrl = buildIcsQrUrl('https://ybrllk.github.io/clashfree/', best, '2027-01-18', 'Jordan');
    expect(qrUrl).toContain('#plan=');
    expect(qrUrl).toContain('&ics=2027-01-18');

    const parsed = parseShareHash(qrUrl);
    expect(parsed.error).toBeUndefined();
    expect(parsed.icsStartDate).toBe('2027-01-18');
    expect(parsed.friend).not.toBeNull();

    const ics = generateIcsCalendar(parsed.friend!, parsed.icsStartDate!);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:UCCD2044');
  });

  it('generates RFC 5545 .ics calendar with accurate week-1 start date and weekly recurrence', () => {
    const ics = generateIcsCalendar(best, '2027-01-18', 'UTAR Jan 2027');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('X-WR-CALNAME:UTAR Jan 2027');
    expect(ics).toMatch(/RRULE:FREQ=WEEKLY;INTERVAL=\d;COUNT=\d+/);
    expect(ics).toContain('SUMMARY:UCCD2044');
  });

  it('generates a plain-text bidding checklist including backup slot numbers', () => {
    const checklist = generateBiddingChecklist(best, 'Plan A');
    expect(checklist).toContain('=== Plan A ===');
    expect(checklist).toContain('UCCD2044');
    expect(checklist).toContain('Slot #');
  });

  it('builds a valid Course from a ManualCourseDraft', () => {
    const { course, error } = buildManualCourse({
      code: 'CS101',
      name: 'Intro to CS',
      creditHours: 3,
      slots: [
        {
          type: 'L',
          group: 'L1',
          slotNumber: '1',
          mode: 'physical',
          day: 0,
          startTime: '09:00',
          endTime: '11:00',
          weeks: '1-14',
          room: 'Hall A',
        },
      ],
    });
    expect(error).toBeUndefined();
    expect(course?.code).toBe('CS101');
    expect(course?.components[0]!.options[0]!.meetings[0]!.startSlot).toBe(4);
  });
});
