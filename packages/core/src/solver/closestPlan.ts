import type { GroupedTimetable } from '../types.js';

/**
 * Finds the plan that changes the fewest classes compared with `anchorShapeKey`.
 * `timetables` is already ranked, so ties resolve to the better-scoring plan.
 *
 * Used after pin / register / "Slot Full!" so the timetable on screen stays put instead of
 * jumping to an unrelated Plan #1 in the middle of registration.
 */
export function findClosestPlanIndex(timetables: readonly GroupedTimetable[], anchorShapeKey: string): number {
  const anchor = new Set(anchorShapeKey.split('|'));
  let bestIdx = 0;
  let bestShared = -1;
  for (let i = 0; i < timetables.length; i++) {
    const key = timetables[i]!.shapeKey;
    if (key === anchorShapeKey) return i;
    let shared = 0;
    for (const token of key.split('|')) if (anchor.has(token)) shared++;
    if (shared > bestShared) {
      bestShared = shared;
      bestIdx = i;
    }
  }
  return bestIdx;
}
