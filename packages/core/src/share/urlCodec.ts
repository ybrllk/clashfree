import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { MAX_WEEKS, SLOTS_PER_DAY, formatWeekMask, minutesToSlot } from '../bitmask.js';
import type {
  ClassMode,
  ComponentType,
  DayIndex,
  FriendSlotSummary,
  FriendTimetable,
  GroupedTimetable,
} from '../types.js';

/** Compact tuple wire format to keep shareable URLs short for WhatsApp / Discord */
interface WirePayloadV1 {
  v: 1;
  n?: string; // optional owner nickname
  // Meetings off the 30-minute grid append their exact start and end minutes
  // [courseCode, courseName, type, group, slotNumber, modeCode, [[day, startSlot, endSlot, weekMask, room], ...]]
  s: Array<[string, string, ComponentType, string, string, number, Array<[DayIndex, number, number, number, string, number?, number?]>]>;
}

const MODE_TO_NUM: Record<ClassMode, number> = { physical: 0, online: 1, hybrid: 2 };
const NUM_TO_MODE: readonly ClassMode[] = ['physical', 'online', 'hybrid'];

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function encodeTimetableToToken(timetable: GroupedTimetable, nickname?: string): string {
  const wire: WirePayloadV1 = {
    v: 1,
    n: nickname?.trim() || undefined,
    s: timetable.slots.map((slot) => [
      slot.courseCode,
      slot.courseName,
      slot.type,
      slot.group,
      slot.slotNumber,
      MODE_TO_NUM[slot.mode],
      slot.meetings.map((m) =>
        m.startMin === undefined
          ? [m.day, m.startSlot, m.endSlot, m.weekMask, m.room]
          : [m.day, m.startSlot, m.endSlot, m.weekMask, m.room, m.startMin, m.endMin]
      ),
    ]),
  };
  const jsonBytes = strToU8(JSON.stringify(wire));
  const compressed = deflateSync(jsonBytes, { level: 9 });
  return bytesToBase64Url(compressed);
}

const COMPONENT_TYPES: readonly ComponentType[] = ['L', 'T', 'P', 'OTHER'];

function isIntIn(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

/**
 * Share links are untrusted input that gets saved to localStorage, so every field is checked:
 * one out-of-range day would otherwise crash the grid on every later visit.
 */
function isValidWireSlot(entry: unknown): entry is WirePayloadV1['s'][number] {
  if (!Array.isArray(entry) || entry.length < 7) return false;
  const [code, name, type, group, slotNumber, , meetings] = entry as unknown[];
  return (
    [code, name, group, slotNumber].every((v) => typeof v === 'string' && v.length <= 200) &&
    COMPONENT_TYPES.includes(type as ComponentType) &&
    Array.isArray(meetings) &&
    meetings.every(
      (m) =>
        Array.isArray(m) &&
        isIntIn(m[0], 0, 6) &&
        isIntIn(m[1], 0, SLOTS_PER_DAY - 1) &&
        isIntIn(m[2], m[1] + 1, SLOTS_PER_DAY) &&
        isIntIn(m[3], 1, 2 ** MAX_WEEKS - 1) &&
        typeof m[4] === 'string' &&
        m[4].length <= 200 &&
        (m.length === 5 ||
          (isIntIn(m[5], 0, 24 * 60) &&
            isIntIn(m[6], m[5] + 1, 24 * 60) &&
            minutesToSlot(m[5]) === m[1] &&
            minutesToSlot(m[6], true) === m[2]))
    )
  );
}

export function decodeTokenToFriendTimetable(
  tokenOrUrl: string,
  fallbackName = 'Friend'
): { friend: FriendTimetable | null; error?: string } {
  try {
    let token = tokenOrUrl.trim();
    if (!token) return { friend: null, error: 'Empty share link or token.' };

    // Extract token from full URL or hash like "https://.../#plan=XYZ" or "#friend=XYZ"
    const hashMatch = token.match(/(?:#|\?|&)(?:plan|friend)=([A-Za-z0-9_-]+)/);
    if (hashMatch) {
      token = hashMatch[1]!;
    }

    const bytes = base64UrlToBytes(token);
    const jsonStr = strFromU8(inflateSync(bytes));
    const wire = JSON.parse(jsonStr) as WirePayloadV1;

    if (!wire || wire.v !== 1 || !Array.isArray(wire.s) || !wire.s.every(isValidWireSlot)) {
      return { friend: null, error: 'Unsupported or corrupted ClashFree share link.' };
    }

    const slots: FriendSlotSummary[] = wire.s.map((entry) => {
      const [courseCode, courseName, type, group, slotNumber, modeNum, meetings] = entry;
      return {
        courseCode,
        courseName,
        type,
        group,
        slotNumber,
        mode: NUM_TO_MODE[modeNum] ?? 'physical',
        meetings: meetings.map(([day, startSlot, endSlot, weekMask, room, startMin, endMin]) => ({
          day,
          startSlot,
          endSlot,
          weekMask,
          weeksLabel: formatWeekMask(weekMask),
          room,
          ...(startMin === undefined ? {} : { startMin, endMin }),
        })),
      };
    });

    const id = `friend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return {
      friend: {
        id,
        name: (typeof wire.n === 'string' && wire.n.trim().slice(0, 60)) || fallbackName,
        visible: true,
        slots,
      },
    };
  } catch {
    return {
      friend: null,
      error: 'This share link is incomplete or damaged. Ask your friend to copy it again.',
    };
  }
}

export function buildShareUrl(baseUrl: string, timetable: GroupedTimetable, nickname?: string): string {
  const token = encodeTimetableToToken(timetable, nickname);
  const cleanBase = baseUrl.split('#')[0] ?? baseUrl;
  return `${cleanBase}#plan=${token}`;
}

export function buildIcsQrUrl(
  baseUrl: string,
  timetable: GroupedTimetable,
  semesterStartMondayIso: string,
  nickname?: string,
  skipHolidays = false
): string {
  const token = encodeTimetableToToken(timetable, nickname);
  const cleanBase = baseUrl.split('#')[0] ?? baseUrl;
  return `${cleanBase}#plan=${token}&ics=${encodeURIComponent(semesterStartMondayIso)}${skipHolidays ? '&skiphol=1' : ''}`;
}

export function parseShareHash(
  hashOrUrl: string,
  fallbackName = 'Shared Timetable'
): { friend: FriendTimetable | null; icsStartDate: string | null; skipHolidays: boolean; error?: string } {
  const { friend, error } = decodeTokenToFriendTimetable(hashOrUrl, fallbackName);
  const icsMatch = hashOrUrl.match(/(?:#|\?|&)ics=(\d{4}-\d{2}-\d{2})/);
  return {
    friend,
    icsStartDate: icsMatch ? icsMatch[1]! : null,
    skipHolidays: /[#?&]skiphol=1\b/.test(hashOrUrl),
    error,
  };
}
