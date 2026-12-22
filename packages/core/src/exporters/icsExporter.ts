import { DAY_NAMES, SLOT_MINUTES, SLOT_ORIGIN_HOUR, weekMaskToList } from '../bitmask.js';
import { addDaysIso, toWeekMonday, type AcademicHoliday } from '../calendar/trimesters.js';
import type { FriendSlotSummary, GroupedTimetable, SlotOption } from '../types.js';

export type IcsExportableSchedule =
  | GroupedTimetable
  | { slots: Array<SlotOption | FriendSlotSummary>; equivalentGroups?: Record<string, SlotOption[]> };

export interface IcsExportOptions {
  /** ISO dates on which no class is held (public holidays) */
  excludeDates?: readonly string[];
}

const TZID = 'Asia/Kuala_Lumpur';

/** Malaysia has been UTC+8 with no daylight saving since 1982, so one STANDARD rule is exact. */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TZID}`,
  'BEGIN:STANDARD',
  'DTSTART:19820101T000000',
  'TZOFFSETFROM:+0800',
  'TZOFFSETTO:+0800',
  'TZNAME:+08',
  'END:STANDARD',
  'END:VTIMEZONE',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function icsLocal(isoDate: string, totalMinutes: number): string {
  return `${isoDate.replace(/-/g, '')}T${pad2(Math.floor(totalMinutes / 60))}${pad2(totalMinutes % 60)}00`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC 5545 §3.1: content lines are folded at 75 octets (not characters). */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let width = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (width + size > 75) {
      out += '\r\n ';
      width = 1;
    }
    out += ch;
    width += size;
  }
  return out;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Generates an RFC 5545 .ics calendar file from a ranked ClashFree timetable or decoded QR schedule.
 *
 * Each class becomes one weekly RRULE, with INTERVAL covering odd/even weeks and EXDATE covering
 * skipped weeks and public holidays. RRULE + EXDATE is used rather than RDATE because it is the
 * recurrence form calendar apps support most consistently on import.
 */
export function generateIcsCalendar(
  timetable: IcsExportableSchedule,
  semesterStartMondayIso: string, // "YYYY-MM-DD" (any day in Week 1; snapped to its Monday)
  calendarName = 'ClashFree Timetable',
  options: IcsExportOptions = {}
): string {
  const week1Monday = toWeekMonday(semesterStartMondayIso);
  if (!week1Monday) {
    throw new RangeError('Pick the Week 1 Monday date before exporting your calendar.');
  }
  const excluded = new Set(options.excludeDates ?? []);

  const dtStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ClashFree//Timetable Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE,
  ];

  const eqMap = timetable.equivalentGroups ?? {};

  for (const slot of timetable.slots) {
    const componentId = 'componentId' in slot ? slot.componentId : `${slot.courseCode}:${slot.type}`;
    const slotUidBase = 'id' in slot ? slot.id : `${componentId}:${slot.group}#${slot.slotNumber}`;
    const remark = 'remark' in slot ? slot.remark : undefined;

    const backups = (eqMap[componentId] ?? [])
      .filter((b) => b.slotNumber !== slot.slotNumber || b.group !== slot.group)
      .map((b) => `${b.group} (#${b.slotNumber})`)
      .join(', ');

    slot.meetings.forEach((meeting, mIdx) => {
      const dateOfWeek = (w: number): string => addDaysIso(week1Monday, (w - 1) * 7 + meeting.day);
      const weeks = weekMaskToList(meeting.weekMask).filter((w) => !excluded.has(dateOfWeek(w)));
      if (weeks.length === 0) return;

      const startMin = SLOT_ORIGIN_HOUR * 60 + meeting.startSlot * SLOT_MINUTES;
      const endMin = SLOT_ORIGIN_HOUR * 60 + meeting.endSlot * SLOT_MINUTES;
      const first = weeks[0]!;
      const last = weeks[weeks.length - 1]!;

      lines.push('BEGIN:VEVENT');
      // Week 1 date is part of the UID: re-importing updates the same events, a new trimester adds new ones
      lines.push(
        `UID:clashfree-${week1Monday}-${slotUidBase.replace(/[^a-zA-Z0-9_-]/g, '_')}-m${mIdx}@clashfree.app`
      );
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART;TZID=${TZID}:${icsLocal(dateOfWeek(first), startMin)}`);
      lines.push(`DTEND;TZID=${TZID}:${icsLocal(dateOfWeek(first), endMin)}`);
      if (weeks.length > 1) {
        const interval = weeks.slice(1).reduce((acc, w) => gcd(acc, w - first), 0);
        const count = (last - first) / interval + 1;
        lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=${interval};COUNT=${count}`);
        const held = new Set(weeks);
        const skipped: string[] = [];
        for (let w = first; w <= last; w += interval) {
          if (!held.has(w)) skipped.push(icsLocal(dateOfWeek(w), startMin));
        }
        if (skipped.length > 0) lines.push(`EXDATE;TZID=${TZID}:${skipped.join(',')}`);
      }
      const descLines = [
        slot.courseName,
        `Slot #${slot.slotNumber} · Mode: ${slot.mode.toUpperCase()}`,
        `Weeks: ${meeting.weeksLabel}`,
        backups ? `Backup groups (same time): ${backups}` : '',
        remark ? `Remark: ${remark}` : '',
      ].filter(Boolean);
      lines.push(`SUMMARY:${escapeIcsText(`${slot.courseCode} ${slot.group} (${slot.type})`)}`);
      lines.push(`LOCATION:${escapeIcsText(meeting.room)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`);
      lines.push('END:VEVENT');
    });
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export interface HolidayClassCount {
  holiday: AcademicHoliday;
  dayName: string;
  classCount: number;
}

/** Lists the public holidays that land on at least one class of this timetable. */
export function findHolidayClasses(
  timetable: IcsExportableSchedule,
  semesterStartMondayIso: string,
  holidays: readonly AcademicHoliday[]
): HolidayClassCount[] {
  const week1Monday = toWeekMonday(semesterStartMondayIso);
  if (!week1Monday) return [];
  const countByDate = new Map<string, number>();
  for (const slot of timetable.slots) {
    for (const m of slot.meetings) {
      for (const w of weekMaskToList(m.weekMask)) {
        const date = addDaysIso(week1Monday, (w - 1) * 7 + m.day);
        countByDate.set(date, (countByDate.get(date) ?? 0) + 1);
      }
    }
  }
  return holidays
    .filter((h) => countByDate.has(h.date))
    .map((holiday) => ({
      holiday,
      dayName: DAY_NAMES[(new Date(`${holiday.date}T00:00:00Z`).getUTCDay() + 6) % 7]!,
      classCount: countByDate.get(holiday.date)!,
    }));
}
