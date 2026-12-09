import { SLOT_MINUTES, SLOT_ORIGIN_HOUR, weekMaskToList } from '../bitmask.js';
import type { FriendSlotSummary, GroupedTimetable, SlotOption } from '../types.js';

export type IcsExportableSchedule =
  | GroupedTimetable
  | { slots: Array<SlotOption | FriendSlotSummary>; equivalentGroups?: Record<string, SlotOption[]> };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIcsLocalDateTime(date: Date, hour: number, minute: number): string {
  return (
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `T${pad2(hour)}${pad2(minute)}00`
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Generates an RFC 5545 .ics calendar file from a ranked ClashFree timetable or decoded QR schedule.
 * Uses exact per-week RDATE entries derived from each meeting's 16-bit weekMask,
 * guaranteeing odd/even weeks and half-semester classes land on the exact right dates
 * across Google Calendar, Apple Calendar, and Outlook.
 */
export function generateIcsCalendar(
  timetable: IcsExportableSchedule,
  semesterStartMondayIso: string, // "YYYY-MM-DD" (Monday of Week 1)
  calendarName = 'ClashFree Timetable'
): string {
  const parts = semesterStartMondayIso.split('-').map((x) => parseInt(x, 10));
  const week1Monday =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0]!, parts[1]! - 1, parts[2]!)
      : new Date();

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
  ];

  const eqMap = timetable.equivalentGroups ?? {};

  for (const slot of timetable.slots) {
    const componentId = 'componentId' in slot ? slot.componentId : `${slot.courseCode}:${slot.type}`;
    const slotUidBase = 'id' in slot ? slot.id : `${slot.courseCode}-${slot.type}-${slot.group}-${slot.slotNumber}`;
    const remark = 'remark' in slot ? slot.remark : undefined;

    const backups = (eqMap[componentId] ?? [])
      .map((b) => `${b.group} (#${b.slotNumber})`)
      .join(', ');

    slot.meetings.forEach((meeting, mIdx) => {
      const weeks = weekMaskToList(meeting.weekMask);
      if (weeks.length === 0) return;

      const startTotalMin = SLOT_ORIGIN_HOUR * 60 + meeting.startSlot * SLOT_MINUTES;
      const endTotalMin = SLOT_ORIGIN_HOUR * 60 + meeting.endSlot * SLOT_MINUTES;
      const startH = Math.floor(startTotalMin / 60);
      const startM = startTotalMin % 60;
      const endH = Math.floor(endTotalMin / 60);
      const endM = endTotalMin % 60;

      const firstWeek = weeks[0]!;
      const firstDate = addDays(week1Monday, (firstWeek - 1) * 7 + meeting.day);
      const dtStart = formatIcsLocalDateTime(firstDate, startH, startM);
      const dtEnd = formatIcsLocalDateTime(firstDate, endH, endM);

      const remainingDates = weeks
        .slice(1)
        .map((w) => {
          const d = addDays(week1Monday, (w - 1) * 7 + meeting.day);
          return formatIcsLocalDateTime(d, startH, startM);
        });

      const summary = `${slot.courseCode} ${slot.group} (${slot.type})`;
      const descLines = [
        `${slot.courseName}`,
        `Slot #${slot.slotNumber} · Mode: ${slot.mode.toUpperCase()}`,
        `Weeks: ${meeting.weeksLabel}`,
        backups ? `Equivalent Groups: ${backups}` : '',
        remark ? `Remark: ${remark}` : '',
      ].filter(Boolean);

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:clashfree-${slotUidBase.replace(/[^a-zA-Z0-9_-]/g, '_')}-m${mIdx}@clashfree.app`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART:${dtStart}`);
      lines.push(`DTEND:${dtEnd}`);
      if (remainingDates.length > 0) {
        lines.push(`RDATE;VALUE=DATE-TIME:${remainingDates.join(',')}`);
      }
      lines.push(`SUMMARY:${escapeIcsText(summary)}`);
      lines.push(`LOCATION:${escapeIcsText(meeting.room)}`);
      lines.push(`DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`);
      lines.push('END:VEVENT');
    });
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
