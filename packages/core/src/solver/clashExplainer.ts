import { ALL_14_WEEKS_MASK, DAY_NAMES, formatClock, formatSlotTime, formatWeekMask, meetingMinutes, meetingsClash, slotOptionsClash } from '../bitmask.js';
import { describeComponentId, describeSlotId } from '../labels.js';
import type {
  ClashExplanation,
  Course,
  FriendTimetable,
  RelaxationSuggestion,
  SlotOption,
  SolverConstraints,
  SolverWeights,
} from '../types.js';
import { DEFAULT_WEIGHTS } from './scorer.js';
import { filterComponentDomains, solveTimetables } from './solver.js';

/** "Mon 11:00–12:00", plus the weeks when it is not the whole trimester */
function describeOverlap(a: SlotOption, b: SlotOption): string {
  for (const ma of a.meetings) {
    const mb = b.meetings.find((m) => meetingsClash(ma, m));
    if (!mb) continue;
    const [ta, tb] = [meetingMinutes(ma), meetingMinutes(mb)];
    const weeks = ma.weekMask & mb.weekMask;
    return `${DAY_NAMES[ma.day]} ${formatClock(Math.max(ta.start, tb.start))}–${formatClock(Math.min(ta.end, tb.end))}${
      weeks === ALL_14_WEEKS_MASK ? '' : ` (${formatWeekMask(weeks)})`
    }`;
  }
  return '';
}

type Domain = ReturnType<typeof filterComponentDomains>[number];

/** "every UECS1001 Lecture", or "every remaining ..." when a filter already ruled some out */
function describeAll({ group, validOptions }: Domain): string {
  const left = validOptions.length < group.options.length ? 'every remaining' : 'every';
  return `${left} ${describeComponentId(group.id)}`;
}

const MAX_CONFLICTS = 3;

/** Names the class pairs that can never fit together, whichever slots are picked. */
function describeConflicts(domains: Domain[]): string[] {
  const found: string[] = [];
  domains.forEach((a, i) => {
    for (const b of domains.slice(i + 1)) {
      const [as, bs] = [a.validOptions.map((o) => o.option), b.validOptions.map((o) => o.option)];
      if (!as.every((x) => bs.every((y) => slotOptionsClash(x, y)))) continue;
      if (as.length === 1 && bs.length === 1) {
        found.push(`${describeSlotId(as[0]!.id)} and ${describeSlotId(bs[0]!.id)} overlap on ${describeOverlap(as[0]!, bs[0]!)}.`);
        continue;
      }
      const [many, other, others] = as.length > 1 ? [a, b, bs] : [b, a, as];
      const target = others.length === 1 ? describeSlotId(others[0]!.id) : describeAll(other);
      const subject = describeAll(many);
      found.push(`${subject[0]!.toUpperCase()}${subject.slice(1)} overlaps ${target}.`);
    }
  });
  return found.length > 0 ? found.slice(0, MAX_CONFLICTS) : ['Any two of these classes fit, but not all of them together.'];
}

/**
 * Computes actionable 1-click relaxation suggestions when 0 valid timetables exist.
 */
export function explainClashes(
  selectedCourses: Course[],
  constraints: SolverConstraints,
  weights: SolverWeights = DEFAULT_WEIGHTS,
  friends: FriendTimetable[] = []
): ClashExplanation {
  const domains = filterComponentDomains(selectedCourses, constraints);
  const fullSet = new Set(constraints.fullSlots);

  const zeroDomainComponents = domains
    .filter((d) => d.validOptions.length === 0)
    .map((d) => {
      const pinnedId = constraints.pinnedSlots[d.group.id];
      const allMarkedFull = d.group.options.every((o) => fullSet.has(o.id));
      let reason = 'Every offered slot overlaps your blocked hours or "No Physical Classes" days.';
      if (allMarkedFull) {
        reason = 'Every offered slot is marked full.';
      } else if (pinnedId) {
        reason = d.group.options.some((o) => o.id === pinnedId)
          ? 'The slot you pinned is marked full, or falls in your blocked hours or "No Physical Classes" days.'
          : 'The slot you pinned is no longer offered.';
      }
      return {
        componentId: d.group.id,
        courseCode: d.group.courseCode,
        type: d.group.type,
        reason,
      };
    });

  const probeConstraints: SolverConstraints = {
    ...constraints,
    topK: 50,
    maxNodes: 40_000,
    probeOnly: true,
  };
  const registered = new Set(constraints.registeredComponents ?? []);
  const selectedCodes = new Set(selectedCourses.map((c) => c.code));

  const suggestions: RelaxationSuggestion[] = [];

  // 1. Group blocked cells by day and probe unblocking contiguous time windows per day
  const blockedByDay = new Map<number, number[]>();
  for (const cell of constraints.blockedCells) {
    const [dStr, sStr] = cell.split('-');
    const d = parseInt(dStr ?? '', 10);
    const s = parseInt(sStr ?? '', 10);
    if (!Number.isNaN(d) && !Number.isNaN(s)) {
      const arr = blockedByDay.get(d) ?? [];
      arr.push(s);
      blockedByDay.set(d, arr);
    }
  }

  for (const [day, rawSlots] of blockedByDay.entries()) {
    const sorted = Array.from(new Set(rawSlots)).sort((a, b) => a - b);
    // Split into contiguous windows (e.g., Mon 08:00-10:00)
    const windows: number[][] = [];
    for (const s of sorted) {
      const prevWin = windows[windows.length - 1];
      if (prevWin && prevWin[prevWin.length - 1]! + 1 === s) {
        prevWin.push(s);
      } else {
        windows.push([s]);
      }
    }

    for (const win of windows) {
      const toRemove = new Set(win.map((s) => `${day}-${s}`));
      const nextBlocked = constraints.blockedCells.filter((c) => !toRemove.has(c));
      const res = solveTimetables(
        selectedCourses,
        { ...probeConstraints, blockedCells: nextBlocked },
        weights,
        friends
      );
      if (res.stats.uniqueShapes > 0) {
        const startLabel = formatSlotTime(win[0]!);
        const endLabel = formatSlotTime(win[win.length - 1]! + 1);
        suggestions.push({
          id: `unblock-${day}-${win[0]}-${win[win.length - 1]}`,
          kind: 'unblock-window',
          label: `Unblock ${DAY_NAMES[day]} ${startLabel}–${endLabel}`,
          detail: `Removes ${win.length} blocked slot(s) on ${DAY_NAMES[day]}`,
          recoveredShapes: res.stats.uniqueShapes,
          recoveredIsLowerBound: res.stats.truncated,
          payload: { blockedCellsToRemove: Array.from(toRemove) },
        });
      }
    }

    // If multiple windows on same day didn't individually recover, try clearing the whole day
    if (windows.length > 1) {
      const toRemove = new Set(sorted.map((s) => `${day}-${s}`));
      const nextBlocked = constraints.blockedCells.filter((c) => !toRemove.has(c));
      const res = solveTimetables(
        selectedCourses,
        { ...probeConstraints, blockedCells: nextBlocked },
        weights,
        friends
      );
      if (res.stats.uniqueShapes > 0) {
        suggestions.push({
          id: `unblock-day-${day}`,
          kind: 'unblock-day',
          label: `Clear all blocked hours on ${DAY_NAMES[day]}`,
          detail: `Frees ${DAY_NAMES[day]} completely`,
          recoveredShapes: res.stats.uniqueShapes,
          recoveredIsLowerBound: res.stats.truncated,
          payload: { blockedCellsToRemove: Array.from(toRemove) },
        });
      }
    }
  }

  // Probe lifting each "No Physical Classes" day
  for (const day of constraints.onlineOnlyDays ?? []) {
    const res = solveTimetables(
      selectedCourses,
      { ...probeConstraints, onlineOnlyDays: constraints.onlineOnlyDays!.filter((d) => d !== day) },
      weights,
      friends
    );
    if (res.stats.uniqueShapes > 0) {
      suggestions.push({
        id: `allow-day-${day}`,
        kind: 'allow-day',
        label: `Allow physical classes on ${DAY_NAMES[day]}`,
        detail: `Turns off "No Physical Classes" for ${DAY_NAMES[day]}`,
        recoveredShapes: res.stats.uniqueShapes,
        recoveredIsLowerBound: res.stats.truncated,
        payload: { onlineOnlyDayToAllow: day },
      });
    }
  }

  // 2. Probe restoring each marked-full slot
  for (const fullId of constraints.fullSlots) {
    if (!selectedCodes.has(fullId.split(':')[0]!)) continue;
    const nextFull = constraints.fullSlots.filter((id) => id !== fullId);
    const res = solveTimetables(
      selectedCourses,
      { ...probeConstraints, fullSlots: nextFull },
      weights,
      friends
    );
    if (res.stats.uniqueShapes > 0) {
      suggestions.push({
        id: `restore-${fullId}`,
        kind: 'restore-full',
        label: `Restore ${describeSlotId(fullId)}`,
        detail: 'Unmarks this slot as full/banned',
        recoveredShapes: res.stats.uniqueShapes,
        recoveredIsLowerBound: res.stats.truncated,
        payload: { fullSlotToRestore: fullId },
      });
    }
  }

  // 3. Probe unpinning each pinned slot
  const loosePins = Object.entries(constraints.pinnedSlots).filter(
    ([compId]) => !registered.has(compId) && selectedCodes.has(compId.split(':')[0]!)
  );
  for (const [compId, optId] of loosePins) {
    const nextPinned = { ...constraints.pinnedSlots };
    delete nextPinned[compId];
    const res = solveTimetables(
      selectedCourses,
      { ...probeConstraints, pinnedSlots: nextPinned },
      weights,
      friends
    );
    if (res.stats.uniqueShapes > 0) {
      suggestions.push({
        id: `unpin-${compId}`,
        kind: 'unpin-slot',
        label: `Unpin ${describeSlotId(optId)}`,
        detail: `Allows solver to choose alternative times for ${describeComponentId(compId)}`,
        recoveredShapes: res.stats.uniqueShapes,
        recoveredIsLowerBound: res.stats.truncated,
        payload: { pinnedComponentToUnpin: compId },
      });
    }
  }

  // Several pins can block each other (typical in Panic Mode, where a whole plan is pinned)
  if (loosePins.length > 1) {
    const loose = new Set(loosePins.map(([compId]) => compId));
    const nextPinned = Object.fromEntries(
      Object.entries(constraints.pinnedSlots).filter(([compId]) => !loose.has(compId))
    );
    const res = solveTimetables(
      selectedCourses,
      { ...probeConstraints, pinnedSlots: nextPinned },
      weights,
      friends
    );
    if (res.stats.uniqueShapes > 0) {
      suggestions.push({
        id: 'unpin-all',
        kind: 'unpin-all',
        label: registered.size > 0 ? 'Re-plan everything not registered' : 'Unpin all slots',
        detail: `Releases ${loose.size} pinned slot(s)${registered.size > 0 ? ' and keeps your registered ones' : ''}`,
        recoveredShapes: res.stats.uniqueShapes,
        recoveredIsLowerBound: res.stats.truncated,
        payload: { pinnedComponentsToUnpin: Array.from(loose) },
      });
    }
  }

  // 4. Probe dropping 1 course (if > 1 selected), never one with a registered class
  if (selectedCourses.length > 1) {
    for (const course of selectedCourses) {
      if (course.components.some((g) => registered.has(g.id))) continue;
      const rest = selectedCourses.filter((c) => c.code !== course.code);
      const res = solveTimetables(rest, probeConstraints, weights, friends);
      if (res.stats.uniqueShapes > 0) {
        suggestions.push({
          id: `drop-${course.code}`,
          kind: 'drop-course',
          label: `Drop ${course.code}`,
          detail: `Clashes with remaining courses (${course.name})`,
          recoveredShapes: res.stats.uniqueShapes,
          recoveredIsLowerBound: res.stats.truncated,
          payload: { courseCodeToDrop: course.code },
        });
      }
    }
  }

  // Prefer non-drop relaxations first, then highest recoveredShapes
  suggestions.sort((a, b) => {
    const aIsDrop = a.kind === 'drop-course' ? 1 : 0;
    const bIsDrop = b.kind === 'drop-course' ? 1 : 0;
    if (aIsDrop !== bIsDrop) return aIsDrop - bIsDrop;
    // Releasing every pin always recovers the most plans, but changes the most: offer it after single fixes
    const aIsAll = a.kind === 'unpin-all' ? 1 : 0;
    const bIsAll = b.kind === 'unpin-all' ? 1 : 0;
    if (aIsAll !== bIsAll) return aIsAll - bIsAll;
    return b.recoveredShapes - a.recoveredShapes;
  });

  // Keep the "release all pins" escape hatch even when six single fixes come before it
  const top = suggestions.slice(0, 6);
  const releaseAll = suggestions.find((s) => s.kind === 'unpin-all');
  if (releaseAll && !top.includes(releaseAll)) top[top.length - 1] = releaseAll;

  // An empty domain already has its own reason, so overlaps would only distract from it
  const conflicts = zeroDomainComponents.length > 0 ? [] : describeConflicts(domains);

  return { zeroDomainComponents, conflicts, suggestions: top };
}
