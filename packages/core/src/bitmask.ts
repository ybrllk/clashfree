import type { DayIndex, Meeting, SlotOption } from './types.js';

export const SLOT_ORIGIN_HOUR = 7; // 07:00
export const SLOT_MINUTES = 30;
export const SLOTS_PER_DAY = 30; // 07:00 to 22:00 (fits cleanly in signed 32-bit int)
export const MAX_WEEKS = 16;
export const ALL_14_WEEKS_MASK = 0x3fff; // bits 0..13 => W1..W14

export const DAY_NAMES: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DAY_MAP: Record<string, DayIndex> = {
  mon: 0,
  monday: 0,
  tue: 1,
  tues: 1,
  tuesday: 1,
  wed: 2,
  wednesday: 2,
  thu: 3,
  thur: 3,
  thurs: 3,
  thursday: 3,
  fri: 4,
  friday: 4,
  sat: 5,
  saturday: 5,
  sun: 6,
  sunday: 6,
};

export function parseDay(raw: string): DayIndex | null {
  const key = raw.trim().toLowerCase().replace(/\.$/, '');
  return DAY_MAP[key] ?? null;
}

/**
 * Parse a single clock string like "08:00 AM", "2:30 PM", "14:00", or "8.30am"
 * into total minutes from midnight.
 */
export function parseClockToMinutes(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/\./g, ':');
  const match = cleaned.match(/^(\d{1,2})\s*:\s*(\d{2})\s*(am|pm)?$/i);
  if (!match) return null;

  let hour = parseInt(match[1]!, 10);
  const minute = parseInt(match[2]!, 10);
  const meridiem = match[3]?.toLowerCase();

  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute >= 60) {
    return null;
  }

  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }

  return hour * 60 + minute;
}

export function minutesToSlot(minutes: number, roundUp = false): number {
  const rel = minutes - SLOT_ORIGIN_HOUR * 60;
  const rawSlot = roundUp ? Math.ceil(rel / SLOT_MINUTES) : Math.floor(rel / SLOT_MINUTES);
  return Math.max(0, Math.min(SLOTS_PER_DAY, rawSlot));
}

const slotToMinutes = (slot: number): number => SLOT_ORIGIN_HOUR * 60 + slot * SLOT_MINUTES;

type MeetingTime = Pick<Meeting, 'startSlot' | 'endSlot' | 'startMin' | 'endMin'>;

/** Real start and end of a class in minutes from midnight */
export function meetingMinutes(m: MeetingTime): { start: number; end: number } {
  return { start: m.startMin ?? slotToMinutes(m.startSlot), end: m.endMin ?? slotToMinutes(m.endSlot) };
}

/** Where a class sits on the drawn grid, in 30-minute ticks. 10:15 is 6.5; hours outside the grid are cut off. */
export function gridSpan(m: MeetingTime): { startSlot: number; endSlot: number } {
  const { start, end } = meetingMinutes(m);
  const tick = (min: number): number => Math.max(0, Math.min(SLOTS_PER_DAY, (min - SLOT_ORIGIN_HOUR * 60) / SLOT_MINUTES));
  return { startSlot: tick(start), endSlot: tick(end) };
}

/** Same key = same day, time and weeks */
export function meetingTimeKey(m: MeetingTime & Pick<Meeting, 'day' | 'weekMask'>): string {
  const exact = m.startMin === undefined ? '' : `~${m.startMin}-${m.endMin}`;
  return `${m.day}:${m.startSlot}-${m.endSlot}:${m.weekMask}${exact}`;
}

/**
 * Parse UTAR time period such as "08:00 AM - 10:00 AM" or "14:00 - 15:30".
 * Times off the 30-minute grid also return their exact minutes.
 */
export function parseTimePeriod(raw: string): MeetingTime | null {
  const parts = raw.split(/\s*(?:[-–—]|\bto\b)\s*/i).filter(Boolean);
  if (parts.length < 2) return null;

  const startMin = parseClockToMinutes(parts[0]!);
  const endMin = parseClockToMinutes(parts[1]!);
  if (startMin === null || endMin === null || endMin <= startMin) return null;

  const startSlot = minutesToSlot(startMin, false);
  const endSlot = minutesToSlot(endMin, true);
  if (endSlot <= startSlot) return null;

  const onGrid = slotToMinutes(startSlot) === startMin && slotToMinutes(endSlot) === endMin;
  return onGrid ? { startSlot, endSlot } : { startSlot, endSlot, startMin, endMin };
}

export function formatSlotTime(slot: number, use12Hour = false): string {
  return formatClock(slotToMinutes(slot), use12Hour);
}

export function formatClock(totalMin: number, use12Hour = false): string {
  const hour24 = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  const mm = String(min).padStart(2, '0');
  if (!use12Hour) {
    return `${String(hour24).padStart(2, '0')}:${mm}`;
  }
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${mm} ${suffix}`;
}

export function formatMeetingTimeRange(m: MeetingTime, use12Hour = false): string {
  const { start, end } = meetingMinutes(m);
  return `${formatClock(start, use12Hour)}–${formatClock(end, use12Hour)}`;
}

function readWeekMask(raw: string): number {
  const lower = raw.trim().toLowerCase();
  const oddOnly = lower.includes('odd');
  const evenOnly = lower.includes('even');
  const numericPart = lower
    .replace(/\bto\b/g, '-')
    .replace(/[‐‑–—~]/g, '-')
    .replace(/[^\d,\s-]/g, ' ')
    // Without this, "1 - 14" would be read as weeks 1 and 14 only
    .replace(/\s*-\s*/g, '-')
    .trim();
  const tokens = numericPart.split(/[,\s]+/).filter(Boolean);

  // A bare "Odd" / "Even" still says which half of the trimester applies
  if (tokens.length === 0) return oddOnly ? 0x1555 : evenOnly ? 0x2aaa : 0;

  let mask = 0;
  for (const token of tokens) {
    const range = token.match(/^(\d+)(?:-(\d+))?$/);
    if (!range) continue;
    const from = parseInt(range[1]!, 10);
    const to = range[2] ? parseInt(range[2], 10) : from;
    for (let w = Math.max(1, from); w <= Math.min(MAX_WEEKS, to); w++) {
      if (oddOnly && w % 2 === 0) continue;
      if (evenOnly && w % 2 === 1) continue;
      mask |= 1 << (w - 1);
    }
  }
  return mask;
}

/** True when `raw` names at least one real teaching week (so the W1–14 fallback was not needed). */
export function isReadableWeekText(raw: string): boolean {
  return readWeekMask(raw) !== 0;
}

/**
 * Parse UTAR WeekNumber strings:
 * - "1-14", "1 - 14", "1–14", "W1-W14", "Week 1 to 14"
 * - "1,3,5,7,9,11,13"
 * - "1-6,8-14"
 * - "1-14(odd)" / "2-14(even)" / "Odd"
 *
 * Empty or unreadable text falls back to W1–14 so a class is never assumed to be absent.
 */
export function parseWeekNumber(raw: string): { weekMask: number; weeksLabel: string } {
  const weekMask = readWeekMask(raw) || ALL_14_WEEKS_MASK;
  return { weekMask, weeksLabel: formatWeekMask(weekMask) };
}

export function weekMaskToList(weekMask: number): number[] {
  const list: number[] = [];
  for (let w = 1; w <= MAX_WEEKS; w++) {
    if ((weekMask & (1 << (w - 1))) !== 0) {
      list.push(w);
    }
  }
  return list;
}

export function formatWeekMask(weekMask: number): string {
  const weeks = weekMaskToList(weekMask);
  if (weeks.length === 0) return 'No weeks';

  // Detect common shorthand labels for clean UI chips
  if (weekMask === 0x3fff) return 'W1–14';
  if (weekMask === 0x007f) return 'W1–7';
  if (weekMask === 0x3f80) return 'W8–14';
  if (weekMask === 0x1555) return 'Odd W';
  if (weekMask === 0x2aaa) return 'Even W';

  // Compress consecutive ranges
  const ranges: string[] = [];
  let start = weeks[0]!;
  let prev = weeks[0]!;
  for (let i = 1; i < weeks.length; i++) {
    const curr = weeks[i]!;
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return `W${ranges.join(',')}`;
}

export function timeRangeToMask(startSlot: number, endSlot: number): number {
  let mask = 0;
  const s = Math.max(0, startSlot);
  const e = Math.min(SLOTS_PER_DAY, endSlot);
  for (let i = s; i < e; i++) {
    mask |= 1 << i;
  }
  return mask;
}

export function meetingsClash(a: Meeting, b: Meeting): boolean {
  if (a.day !== b.day) return false;
  if ((a.weekMask & b.weekMask) === 0) return false;
  const timeA = meetingMinutes(a);
  const timeB = meetingMinutes(b);
  return timeA.start < timeB.end && timeB.start < timeA.end;
}

export function slotOptionsClash(a: SlotOption, b: SlotOption): boolean {
  for (const ma of a.meetings) {
    for (const mb of b.meetings) {
      if (meetingsClash(ma, mb)) return true;
    }
  }
  return false;
}
