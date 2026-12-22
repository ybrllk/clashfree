/**
 * Built-in academic calendar presets so students never have to look up "Week 1 Monday".
 * All dates are plain "YYYY-MM-DD" strings (Malaysia local dates).
 */
export interface AcademicHoliday {
  date: string;
  name: string;
  /** Islamic-calendar dates can shift by a day once the moon sighting is announced */
  tentative?: boolean;
}

export interface TrimesterPreset {
  id: string;
  label: string;
  week1Monday: string;
  teachingEnd: string;
  examStart: string;
  examEnd: string;
  /** Public holidays inside the teaching period that apply to both Selangor and Perak campuses */
  holidays: readonly AcademicHoliday[];
}

export const TRIMESTER_PRESETS: readonly TrimesterPreset[] = [
  {
    id: 'utar-202701',
    label: 'UTAR Jan 2027',
    week1Monday: '2027-01-25',
    teachingEnd: '2027-05-02',
    examStart: '2027-05-03',
    examEnd: '2027-05-23',
    holidays: [
      { date: '2027-02-06', name: 'Chinese New Year' },
      { date: '2027-02-07', name: 'Chinese New Year (Day 2)' },
      { date: '2027-02-08', name: 'Chinese New Year (replacement)' },
      { date: '2027-02-24', name: 'Nuzul Al-Quran', tentative: true },
      { date: '2027-03-10', name: 'Hari Raya Aidilfitri', tentative: true },
      { date: '2027-03-11', name: 'Hari Raya Aidilfitri (Day 2)', tentative: true },
      { date: '2027-05-01', name: 'Labour Day' },
    ],
  },
];

export const DEFAULT_TRIMESTER: TrimesterPreset = TRIMESTER_PRESETS[0]!;

const DAY_MS = 86_400_000;

function parseIsoDateUtc(iso: string): number | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  // Reject overflow such as 2027-02-31
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

/** Adds whole days to an ISO date without ever touching the device timezone. */
export function addDaysIso(iso: string, days: number): string {
  const ms = parseIsoDateUtc(iso);
  if (ms === null) throw new RangeError(`Invalid date: "${iso}"`);
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Snaps any date to the Monday of its week (Mon..Sun). Returns null for empty/invalid input.
 * Without this, picking a Tuesday as "Week 1" would silently shift every class by one day.
 */
export function toWeekMonday(iso: string): string | null {
  const ms = parseIsoDateUtc(iso);
  if (ms === null) return null;
  const mondayOffset = (new Date(ms).getUTCDay() + 6) % 7;
  return new Date(ms - mondayOffset * DAY_MS).toISOString().slice(0, 10);
}

export function findTrimesterPreset(week1Iso: string): TrimesterPreset | null {
  const monday = toWeekMonday(week1Iso);
  return TRIMESTER_PRESETS.find((p) => p.week1Monday === monday) ?? null;
}
