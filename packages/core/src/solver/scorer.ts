import { SLOT_MINUTES } from '../bitmask.js';
import type {
  DayIndex,
  FriendSlotSummary,
  FriendTimetable,
  ScoreBreakdown,
  SlotOption,
  SolverWeights,
} from '../types.js';

export const DEFAULT_WEIGHTS: SolverWeights = {
  campusDays: 40,
  avoidEarly: 30,
  protectLunch: 20,
  minimizeGaps: 25,
  friendSync: 0,
};

export interface PreferencePreset {
  id: string;
  label: string;
  description: string;
  weights: SolverWeights;
}

export const PREFERENCE_PRESETS: readonly PreferencePreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Smooth mix of fewer campus days, reasonable mornings, lunch & low gaps',
    weights: { campusDays: 40, avoidEarly: 30, protectLunch: 20, minimizeGaps: 25, friendSync: 20 },
  },
  {
    id: 'sleepIn',
    label: 'Sleep In',
    description: 'Strongly avoids classes before 10:00 AM',
    weights: { campusDays: 15, avoidEarly: 95, protectLunch: 20, minimizeGaps: 15, friendSync: 15 },
  },
  {
    id: 'fewestDays',
    label: 'Fewest Campus Days',
    description: 'Packs physical classes into as few days on campus as possible',
    weights: { campusDays: 95, avoidEarly: 15, protectLunch: 15, minimizeGaps: 25, friendSync: 15 },
  },
  {
    id: 'compact',
    label: 'Zero Gaps',
    description: 'Minimizes awkward dead hours between back-to-back classes',
    weights: { campusDays: 30, avoidEarly: 15, protectLunch: 15, minimizeGaps: 95, friendSync: 15 },
  },
  {
    id: 'friendFirst',
    label: 'Sync Friends',
    description: 'Prioritizes matching tutorial/practical slots & shared lunch breaks',
    weights: { campusDays: 25, avoidEarly: 20, protectLunch: 20, minimizeGaps: 20, friendSync: 95 },
  },
];

// Lunch window: 12:00 (slot 10) to 14:00 (slot 14) => 4 x 30-min ticks
export const LUNCH_START_SLOT = 10;
const LUNCH_END_SLOT = 14;
const REQUIRED_FREE_LUNCH_TICKS = 2; // At least 1 continuous hour free between 12:00 and 14:00

/** True when a friend attends the same class: same group, or same course/type at the same time and weeks. */
export function sharesFriendSlot(mine: SlotOption, theirs: FriendSlotSummary): boolean {
  if (mine.courseCode !== theirs.courseCode || mine.type !== theirs.type) return false;
  return (
    mine.group === theirs.group ||
    mine.meetings.some((mm) =>
      theirs.meetings.some(
        (fm) =>
          mm.day === fm.day &&
          mm.startSlot === fm.startSlot &&
          mm.endSlot === fm.endSlot &&
          (mm.weekMask & fm.weekMask) !== 0
      )
    )
  );
}

/**
 * Score a valid candidate timetable (all SlotOptions already confirmed clash-free).
 */
export function scoreTimetable(
  slots: SlotOption[],
  weights: SolverWeights,
  friends: FriendTimetable[] = [],
  earlyCutoffSlot = 6 // 10:00 AM
): ScoreBreakdown {
  const activeDays = new Set<DayIndex>();
  const physicalDays = new Set<DayIndex>();
  // Track occupied 30-min ticks per day (union across weeks for schedule feel)
  const dayTickSets: Set<number>[] = Array.from({ length: 7 }, () => new Set<number>());

  let earlyTicks = 0;

  for (const slot of slots) {
    for (const m of slot.meetings) {
      activeDays.add(m.day);
      if (slot.mode === 'physical' || slot.mode === 'hybrid') {
        physicalDays.add(m.day);
      }
      const set = dayTickSets[m.day]!;
      for (let t = m.startSlot; t < m.endSlot; t++) {
        set.add(t);
        if (t < earlyCutoffSlot) {
          earlyTicks++;
        }
      }
    }
  }

  // Calculate dead gaps & protected lunch windows per active day
  let totalGapTicks = 0;
  let lunchFreeDays = 0;
  const weekdayList: DayIndex[] = [0, 1, 2, 3, 4];

  for (let d = 0; d < 7; d++) {
    const ticks = Array.from(dayTickSets[d]!).sort((a, b) => a - b);
    if (ticks.length > 1) {
      for (let i = 1; i < ticks.length; i++) {
        const diff = ticks[i]! - ticks[i - 1]! - 1;
        if (diff > 0) totalGapTicks += diff;
      }
    }

    if (d < 5) {
      // Check if at least 2 consecutive ticks (1 hour) are free in [12:00, 14:00)
      let maxFreeRun = 0;
      let run = 0;
      for (let t = LUNCH_START_SLOT; t < LUNCH_END_SLOT; t++) {
        if (!dayTickSets[d]!.has(t)) {
          run++;
          if (run > maxFreeRun) maxFreeRun = run;
        } else {
          run = 0;
        }
      }
      if (maxFreeRun >= REQUIRED_FREE_LUNCH_TICKS) {
        lunchFreeDays++;
      }
    }
  }

  const freeDays = weekdayList.filter((d) => !activeDays.has(d));

  // Friend synchronization score (shared exact course/type/time slots + shared free lunch days)
  const visibleFriends = friends.filter((f) => f.visible && f.slots.length > 0);
  let sharedFriendSlots = 0;
  let sharedFriendLunches = 0;
  let friendRatio = 0;

  if (visibleFriends.length > 0) {
    let possibleSharedSlots = 0;
    for (const friend of visibleFriends) {
      const friendLunchBusy = new Set<number>();
      for (const fs of friend.slots) {
        const matchingMine = slots.find(
          (s) => s.courseCode === fs.courseCode && s.type === fs.type
        );
        if (matchingMine) {
          possibleSharedSlots++;
          if (sharesFriendSlot(matchingMine, fs)) sharedFriendSlots++;
        }
        for (const fm of fs.meetings) {
          for (let t = fm.startSlot; t < fm.endSlot; t++) {
            if (t >= LUNCH_START_SLOT && t < LUNCH_END_SLOT) {
              friendLunchBusy.add(fm.day * 100 + t);
            }
          }
        }
      }

      // Check shared free 1-hour lunch on Mon..Fri
      for (let d = 0; d < 5; d++) {
        let run = 0;
        let hasSharedLunch = false;
        for (let t = LUNCH_START_SLOT; t < LUNCH_END_SLOT; t++) {
          const bothFree = !dayTickSets[d]!.has(t) && !friendLunchBusy.has(d * 100 + t);
          if (bothFree) {
            run++;
            if (run >= REQUIRED_FREE_LUNCH_TICKS) hasSharedLunch = true;
          } else {
            run = 0;
          }
        }
        if (hasSharedLunch) sharedFriendLunches++;
      }
    }

    const slotShareRatio = possibleSharedSlots > 0 ? sharedFriendSlots / possibleSharedSlots : 0;
    const lunchShareRatio = sharedFriendLunches / (5 * visibleFriends.length);
    friendRatio = Math.min(1, slotShareRatio * 0.75 + lunchShareRatio * 0.25);
  }

  // Normalized component scores (0..1) scaled by weights
  const sCampus = Math.max(0, (5 - Math.min(5, physicalDays.size)) / 5) * weights.campusDays;
  const sEarly = Math.max(0, 1 - earlyTicks / 12) * weights.avoidEarly;
  const sLunch = (lunchFreeDays / 5) * weights.protectLunch;
  const sGaps = Math.max(0, 1 - totalGapTicks / 16) * weights.minimizeGaps;
  const sFriend = friendRatio * weights.friendSync;

  const total = sCampus + sEarly + sLunch + sGaps + sFriend;

  return {
    total: Number(total.toFixed(1)),
    campusDays: Number(sCampus.toFixed(1)),
    avoidEarly: Number(sEarly.toFixed(1)),
    protectLunch: Number(sLunch.toFixed(1)),
    minimizeGaps: Number(sGaps.toFixed(1)),
    friendSync: Number(sFriend.toFixed(1)),
    physicalDayCount: physicalDays.size,
    activeDayCount: activeDays.size,
    freeDays,
    totalGapMinutes: totalGapTicks * SLOT_MINUTES,
    earlyMinutes: earlyTicks * SLOT_MINUTES,
    lunchFreeDays,
    sharedFriendSlots,
    sharedFriendLunches,
  };
}
