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

/**
 * Parse UTAR time period such as "08:00 AM - 10:00 AM" or "14:00 - 15:30".
 */
export function parseTimePeriod(raw: string): { startSlot: number; endSlot: number } | null {
  const parts = raw.split(/\s*[-–—to]+\s*/i).filter(Boolean);
  if (parts.length < 2) return null;

  const startMin = parseClockToMinutes(parts[0]!);
  const endMin = parseClockToMinutes(parts[1]!);
  if (startMin === null || endMin === null || endMin <= startMin) return null;

  const startSlot = minutesToSlot(startMin, false);
  const endSlot = minutesToSlot(endMin, true);
  if (endSlot <= startSlot) return null;

  return { startSlot, endSlot };
}

export function formatSlotTime(slot: number, use12Hour = false): string {
  const totalMin = SLOT_ORIGIN_HOUR * 60 + slot * SLOT_MINUTES;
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

export function formatMeetingTimeRange(m: Pick<Meeting, 'startSlot' | 'endSlot'>, use12Hour = false): string {
  return `${formatSlotTime(m.startSlot, use12Hour)}–${formatSlotTime(m.endSlot, use12Hour)}`;
}

/**
 * Parse UTAR WeekNumber strings:
 * - "1-14"
 * - "1-7"
 * - "1,3,5,7,9,11,13"
 * - "1-6,8-14"
 * - "1-14(odd)" / "2-14(even)"
 */
export function parseWeekNumber(raw: string): { weekMask: number; weeksLabel: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { weekMask: ALL_14_WEEKS_MASK, weeksLabel: 'W1-14' };
  }

  const lower = trimmed.toLowerCase();
  const oddOnly = lower.includes('odd');
  const evenOnly = lower.includes('even');
  const numericPart = lower.replace(/\(?(odd|even)\)?/g, '').replace(/w/gi, '').trim();

  let mask = 0;
  const tokens = numericPart.split(/[,\s]+/).filter(Boolean);

  for (const token of tokens) {
    if (token.includes('-')) {
      const [aStr, bStr] = token.split('-');
      const a = parseInt(aStr ?? '', 10);
      const b = parseInt(bStr ?? '', 10);
      if (!Number.isNaN(a) && !Number.isNaN(b) && a <= b) {
        for (let w = Math.max(1, a); w <= Math.min(MAX_WEEKS, b); w++) {
          if (oddOnly && w % 2 === 0) continue;
          if (evenOnly && w % 2 === 1) continue;
          mask |= 1 << (w - 1);
        }
      }
    } else {
      const w = parseInt(token, 10);
      if (!Number.isNaN(w) && w >= 1 && w <= MAX_WEEKS) {
        if (oddOnly && w % 2 === 0) continue;
        if (evenOnly && w % 2 === 1) continue;
        mask |= 1 << (w - 1);
      }
    }
  }

  if (mask === 0) {
    mask = ALL_14_WEEKS_MASK;
  }

  return { weekMask: mask, weeksLabel: formatWeekMask(mask) };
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
  const timeA = timeRangeToMask(a.startSlot, a.endSlot);
  const timeB = timeRangeToMask(b.startSlot, b.endSlot);
  return (timeA & timeB) !== 0;
}

export function slotOptionsClash(a: SlotOption, b: SlotOption): boolean {
  for (const ma of a.meetings) {
    for (const mb of b.meetings) {
      if (meetingsClash(ma, mb)) return true;
    }
  }
  return false;
}
