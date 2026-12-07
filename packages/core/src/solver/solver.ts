import { MAX_WEEKS, timeRangeToMask } from '../bitmask.js';
import type {
  ComponentGroup,
  Course,
  FriendTimetable,
  GroupedTimetable,
  MrvStepInfo,
  SlotOption,
  SolveResult,
  SolverConstraints,
  SolverWeights,
} from '../types.js';
import { DEFAULT_WEIGHTS, scoreTimetable } from './scorer.js';

interface CompiledMask {
  day: number;
  timeBits: number;
  weekBits: number;
  activeWeeks: number[];
}

interface CompiledOption {
  option: SlotOption;
  masks: CompiledMask[];
  shapeToken: string;
}

function compileOption(option: SlotOption): CompiledOption {
  const masks: CompiledMask[] = option.meetings.map((m) => {
    const activeWeeks: number[] = [];
    for (let w = 0; w < MAX_WEEKS; w++) {
      if ((m.weekMask & (1 << w)) !== 0) activeWeeks.push(w);
    }
    return {
      day: m.day,
      timeBits: timeRangeToMask(m.startSlot, m.endSlot),
      weekBits: m.weekMask,
      activeWeeks,
    };
  });

  const meetingSigs = option.meetings
    .map((m) => `${m.day}:${m.startSlot}-${m.endSlot}:${m.weekMask}`)
    .sort()
    .join(',');
  const shapeToken = `${option.componentId}@${option.mode}@${meetingSigs}`;

  return { option, masks, shapeToken };
}

export function buildBlockedDayMasks(blockedCells: string[]): Int32Array {
  const masks = new Int32Array(7);
  for (const cell of blockedCells) {
    const [dStr, sStr] = cell.split('-');
    const d = parseInt(dStr ?? '', 10);
    const s = parseInt(sStr ?? '', 10);
    if (!Number.isNaN(d) && !Number.isNaN(s) && d >= 0 && d < 7 && s >= 0 && s < 30) {
      masks[d] = masks[d]! | (1 << s);
    }
  }
  return masks;
}

/**
 * Filter each component group against hard static constraints (blocked cells, full slots, pinned slots, online-only days).
 */
export function filterComponentDomains(
  courses: Course[],
  constraints: SolverConstraints
): Array<{ group: ComponentGroup; validOptions: CompiledOption[] }> {
  const blockedDayMasks = buildBlockedDayMasks(constraints.blockedCells);
  const fullSet = new Set(constraints.fullSlots);
  const onlineOnlySet = new Set(constraints.onlineOnlyDays ?? []);

  const domains: Array<{ group: ComponentGroup; validOptions: CompiledOption[] }> = [];

  for (const course of courses) {
    for (const group of course.components) {
      const pinnedId = constraints.pinnedSlots[group.id];
      const validOptions: CompiledOption[] = [];

      for (const opt of group.options) {
        if (fullSet.has(opt.id)) continue;
        if (pinnedId && opt.id !== pinnedId) continue;

        const compiled = compileOption(opt);

        let blocked = false;
        for (const m of compiled.masks) {
          if ((blockedDayMasks[m.day]! & m.timeBits) !== 0) {
            blocked = true;
            break;
          }
          if (opt.mode !== 'online' && onlineOnlySet.has(m.day as 0 | 1 | 2 | 3 | 4 | 5 | 6)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          validOptions.push(compiled);
        }
      }

      domains.push({ group, validOptions });
    }
  }

  return domains;
}

/**
 * Week-aware MRV backtracking solver with time-shape deduplication and Top-K ranking.
 */
export function solveTimetables(
  selectedCourses: Course[],
  constraints: SolverConstraints,
  weights: SolverWeights = DEFAULT_WEIGHTS,
  friends: FriendTimetable[] = []
): SolveResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const topK = constraints.topK ?? 200;
  const maxNodes = constraints.maxNodes ?? 250_000;
  const earlyCutoffSlot = constraints.earlyCutoffSlot ?? 6;

  if (selectedCourses.length === 0) {
    return {
      timetables: [],
      stats: {
        rawCombinations: 0,
        uniqueShapes: 0,
        nodesVisited: 0,
        cartesianEstimate: 0,
        solveMs: 0,
        truncated: false,
        mrvOrder: [],
      },
    };
  }

  const domains = filterComponentDomains(selectedCourses, constraints);
  const cartesianEstimate = domains.reduce((acc, d) => acc * Math.max(1, d.validOptions.length), 1);

  // Dynamic MRV ordering: fewest valid options first so dead branches fail fast near the root
  const mrv = [...domains].sort((a, b) => a.validOptions.length - b.validOptions.length);

  const mrvOrder: MrvStepInfo[] = mrv.map((d) => ({
    componentId: d.group.id,
    courseCode: d.group.courseCode,
    type: d.group.type,
    validOptionCount: d.validOptions.length,
    totalOptionCount: d.group.options.length,
  }));

  // Collapse identical-shape options *before* search to avoid multiplying equivalent backup groups!
  // Example: if P1 & P2 have the exact same day/time/weeks/mode, we only branch ONCE during search,
  // and track the equivalent options list directly — giving exponential speedup!
  interface CollapsedBranch {
    representative: CompiledOption;
    equivalents: SlotOption[];
  }

  const collapsedMrv: Array<{ group: ComponentGroup; branches: CollapsedBranch[] }> = mrv.map((d) => {
    const byShape = new Map<string, CollapsedBranch>();
    for (const c of d.validOptions) {
      const existing = byShape.get(c.shapeToken);
      if (existing) {
        existing.equivalents.push(c.option);
      } else {
        byShape.set(c.shapeToken, { representative: c, equivalents: [c.option] });
      }
    }
    return { group: d.group, branches: Array.from(byShape.values()) };
  });

  // Re-sort after shape collapsing by fewest distinct shapes first (even sharper MRV!)
  collapsedMrv.sort((a, b) => a.branches.length - b.branches.length);

  const hasEmptyDomain = collapsedMrv.some((d) => d.branches.length === 0);
  if (hasEmptyDomain) {
    const solveMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return {
      timetables: [],
      stats: {
        rawCombinations: 0,
        uniqueShapes: 0,
        nodesVisited: 0,
        cartesianEstimate,
        solveMs: Number(Math.max(0.1, solveMs).toFixed(2)),
        truncated: false,
        mrvOrder,
      },
    };
  }

  // Flat 16 weeks x 7 days bitmask occupancy grid (30-bit time masks)
  const occupancy = new Int32Array(MAX_WEEKS * 7);
  const chosen: CollapsedBranch[] = new Array(collapsedMrv.length);

  let nodesVisited = 0;
  let rawCombinations = 0;
  let uniqueShapes = 0;
  let truncated = false;

  // Bounded Top-K collection (sorted descending by score when full or at end)
  const results: GroupedTimetable[] = [];
  let minScoreInTopK = -Infinity;

  function canPlace(opt: CompiledOption): boolean {
    for (let i = 0; i < opt.masks.length; i++) {
      const m = opt.masks[i]!;
      const tb = m.timeBits;
      const day = m.day;
      const weeks = m.activeWeeks;
      for (let j = 0; j < weeks.length; j++) {
        if ((occupancy[weeks[j]! * 7 + day]! & tb) !== 0) {
          return false;
        }
      }
    }
    return true;
  }

  function applyPlace(opt: CompiledOption, add: boolean): void {
    for (let i = 0; i < opt.masks.length; i++) {
      const m = opt.masks[i]!;
      const tb = m.timeBits;
      const day = m.day;
      const weeks = m.activeWeeks;
      for (let j = 0; j < weeks.length; j++) {
        const idx = weeks[j]! * 7 + day;
        if (add) {
          occupancy[idx] = occupancy[idx]! | tb;
        } else {
          occupancy[idx] = occupancy[idx]! & ~tb;
        }
      }
    }
  }

  function insertTopK(candidate: GroupedTimetable): void {
    if (results.length < topK) {
      results.push(candidate);
      if (results.length === topK) {
        results.sort((a, b) => b.score.total - a.score.total);
        minScoreInTopK = results[results.length - 1]!.score.total;
      }
      return;
    }

    if (candidate.score.total <= minScoreInTopK) return;

    // Replace worst item and re-sort (K <= 200 so insertion is microseconds)
    results[results.length - 1] = candidate;
    let i = results.length - 1;
    while (i > 0 && results[i]!.score.total > results[i - 1]!.score.total) {
      const tmp = results[i - 1]!;
      results[i - 1] = results[i]!;
      results[i] = tmp;
      i--;
    }
    minScoreInTopK = results[results.length - 1]!.score.total;
  }

  function backtrack(depth: number): void {
    if (truncated) return;

    if (depth === collapsedMrv.length) {
      uniqueShapes++;
      let comboCount = 1;
      const slots: SlotOption[] = [];
      const equivalentGroups: Record<string, SlotOption[]> = {};
      const tokens: string[] = [];

      for (let i = 0; i < chosen.length; i++) {
        const br = chosen[i]!;
        comboCount *= br.equivalents.length;
        slots.push(br.representative.option);
        equivalentGroups[br.representative.option.componentId] = br.equivalents;
        tokens.push(br.representative.shapeToken);
      }

      rawCombinations += comboCount;
      const score = scoreTimetable(slots, weights, friends, earlyCutoffSlot);

      // Fast reject before allocating sorted key if Top-K is full and score is too low
      if (results.length >= topK && score.total <= minScoreInTopK) {
        return;
      }

      slots.sort((a, b) => a.componentId.localeCompare(b.componentId));
      tokens.sort();
      insertTopK({
        shapeKey: tokens.join('|'),
        slots,
        equivalentGroups,
        comboCount,
        score,
      });
      return;
    }

    const branches = collapsedMrv[depth]!.branches;
    for (let i = 0; i < branches.length; i++) {
      nodesVisited++;
      if (nodesVisited > maxNodes) {
        truncated = true;
        return;
      }
      const br = branches[i]!;
      if (canPlace(br.representative)) {
        applyPlace(br.representative, true);
        chosen[depth] = br;
        backtrack(depth + 1);
        applyPlace(br.representative, false);
        if (truncated) return;
      }
    }
  }

  backtrack(0);

  results.sort((a, b) => b.score.total - a.score.total);

  const solveMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    timetables: results,
    stats: {
      rawCombinations,
      uniqueShapes,
      nodesVisited,
      cartesianEstimate,
      solveMs: Number(Math.max(0.1, solveMs).toFixed(2)),
      truncated,
      mrvOrder,
    },
  };
}
