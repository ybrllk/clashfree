import { slotOptionsClash, timeRangeToMask } from '../bitmask.js';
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
import { DEFAULT_WEIGHTS, LUNCH_START_SLOT, scoreTimetable, sharesFriendSlot } from './scorer.js';

interface CompiledMask {
  day: number;
  timeBits: number;
}

interface CompiledOption {
  option: SlotOption;
  masks: CompiledMask[];
  shapeToken: string;
}

function compileOption(option: SlotOption): CompiledOption {
  const masks: CompiledMask[] = option.meetings.map((m) => ({
    day: m.day,
    timeBits: timeRangeToMask(m.startSlot, m.endSlot),
  }));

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

const BEAM_WIDTH = 1500;

interface BranchProfile {
  dayBits: Int32Array;
  physicalDays: number;
  earlyTicks: number;
  friendHits: number;
}

interface BeamState extends BranchProfile {
  choice: number[];
  allowed: Int32Array;
  value: number;
}

function popcount(v: number): number {
  let n = v - ((v >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function buildBranchProfile(option: SlotOption, friends: FriendTimetable[], earlyCutoffSlot: number): BranchProfile {
  const dayBits = new Int32Array(7);
  let physicalDays = 0;
  let earlyTicks = 0;
  for (const m of option.meetings) {
    dayBits[m.day]! |= timeRangeToMask(m.startSlot, m.endSlot);
    if (option.mode !== 'online') physicalDays |= 1 << m.day;
    earlyTicks += Math.max(0, Math.min(m.endSlot, earlyCutoffSlot) - m.startSlot);
  }
  let friendHits = 0;
  for (const f of friends) {
    if (f.visible && f.slots.some((fs) => sharesFriendSlot(option, fs))) friendHits++;
  }
  return { dayBits, physicalDays, earlyTicks, friendHits };
}

/** Cheap bit-level version of scoreTimetable() for ranking partial timetables inside the beam. */
function partialValue(state: BeamState, add: BranchProfile, weights: SolverWeights): number {
  let gapTicks = 0;
  let lunchDays = 0;
  for (let d = 0; d < 7; d++) {
    const bits = state.dayBits[d]! | add.dayBits[d]!;
    if (bits !== 0) {
      const lowest = 31 - Math.clz32(bits & -bits);
      const highest = 31 - Math.clz32(bits);
      gapTicks += highest - lowest + 1 - popcount(bits);
    }
    if (d < 5) {
      const freeLunch = ~(bits >>> LUNCH_START_SLOT) & 0b1111; // 12:00–14:00 as four half-hours
      if ((freeLunch & (freeLunch >>> 1)) !== 0) lunchDays++;
    }
  }
  const physical = Math.min(5, popcount(state.physicalDays | add.physicalDays));
  return (
    ((5 - physical) / 5) * weights.campusDays +
    Math.max(0, 1 - (state.earlyTicks + add.earlyTicks) / 12) * weights.avoidEarly +
    (lunchDays / 5) * weights.protectLunch +
    Math.max(0, 1 - gapTicks / 16) * weights.minimizeGaps +
    ((state.friendHits + add.friendHits) / 10) * weights.friendSync
  );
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

  // Clashes are pairwise, so compute each week-aware clash once and search with bitsets.
  // compat[b] has bit x set when branch x can share a timetable with branch b.
  const depthCount = collapsedMrv.length;
  const flat: CollapsedBranch[] = collapsedMrv.flatMap((d) => d.branches);
  const depthStart: number[] = [];
  {
    let offset = 0;
    for (const d of collapsedMrv) {
      depthStart.push(offset);
      offset += d.branches.length;
    }
    depthStart.push(offset);
  }
  const words = Math.ceil(flat.length / 32);
  const compat: Int32Array[] = flat.map(() => new Int32Array(words));
  for (let d1 = 0; d1 < depthCount; d1++) {
    for (let x = depthStart[d1]!; x < depthStart[d1 + 1]!; x++) {
      for (let y = depthStart[d1 + 1]!; y < flat.length; y++) {
        if (!slotOptionsClash(flat[x]!.representative.option, flat[y]!.representative.option)) {
          compat[x]![y >> 5]! |= 1 << (y & 31);
          compat[y]![x >> 5]! |= 1 << (x & 31);
        }
      }
    }
  }
  const depthMasks: Int32Array[] = collapsedMrv.map((_, d) => {
    const mask = new Int32Array(words);
    for (let x = depthStart[d]!; x < depthStart[d + 1]!; x++) mask[x >> 5]! |= 1 << (x & 31);
    return mask;
  });

  /** Forward check: does every component after `depth` still have at least one usable slot? */
  function remainingFeasible(allowed: Int32Array, depth: number): boolean {
    for (let d = depth + 1; d < depthCount; d++) {
      const mask = depthMasks[d]!;
      let any = false;
      for (let w = 0; w < words; w++) {
        if ((allowed[w]! & mask[w]!) !== 0) {
          any = true;
          break;
        }
      }
      if (!any) return false;
    }
    return true;
  }

  const chosen: number[] = new Array<number>(depthCount).fill(0);

  let nodesVisited = 0;
  let rawCombinations = 0;
  let uniqueShapes = 0;
  let truncated = false;

  // Bounded Top-K collection (sorted descending by score when full or at end)
  const results: GroupedTimetable[] = [];
  let minScoreInTopK = -Infinity;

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

  /** Scores one complete choice (flat branch index per depth) and offers it to the Top-K list. */
  function submit(choice: readonly number[]): number {
    let comboCount = 1;
    const slots: SlotOption[] = [];
    for (let i = 0; i < choice.length; i++) {
      const br = flat[choice[i]!]!;
      comboCount *= br.equivalents.length;
      slots.push(br.representative.option);
    }
    const score = scoreTimetable(slots, weights, friends, earlyCutoffSlot);
    if (results.length >= topK && score.total <= minScoreInTopK) return comboCount;

    const equivalentGroups: Record<string, SlotOption[]> = {};
    const tokens: string[] = [];
    for (let i = 0; i < choice.length; i++) {
      const br = flat[choice[i]!]!;
      equivalentGroups[br.representative.option.componentId] = br.equivalents;
      tokens.push(br.representative.shapeToken);
    }
    const shapeKey = tokens.sort().join('|');
    // Only the guided pass can revisit a plan the exhaustive pass already found
    if (truncated && results.some((r) => r.shapeKey === shapeKey)) return comboCount;
    slots.sort((a, b) => a.componentId.localeCompare(b.componentId));
    insertTopK({ shapeKey, slots, equivalentGroups, comboCount, score });
    return comboCount;
  }

  // Pass 1: exhaustive search. Finishes for typical course loads.
  const allowedStack: Int32Array[] = Array.from({ length: depthCount + 1 }, () => new Int32Array(words));
  allowedStack[0]!.fill(-1);

  function backtrack(depth: number): void {
    if (depth === depthCount) {
      uniqueShapes++;
      rawCombinations += submit(chosen);
      return;
    }
    const allowed = allowedStack[depth]!;
    const next = allowedStack[depth + 1]!;
    for (let x = depthStart[depth]!; x < depthStart[depth + 1]!; x++) {
      if (++nodesVisited > maxNodes) {
        truncated = true;
        return;
      }
      if ((allowed[x >> 5]! & (1 << (x & 31))) === 0) continue;
      const c = compat[x]!;
      for (let w = 0; w < words; w++) next[w] = allowed[w]! & c[w]!;
      if (!remainingFeasible(next, depth)) continue;
      chosen[depth] = x;
      backtrack(depth + 1);
      if (truncated) return;
    }
  }

  backtrack(0);

  // Pass 2: too many combinations to try them all. Pass 1 only saw one corner of the search space,
  // so run a beam search that grows the most promising partial timetables from every corner.
  if (truncated && !(constraints.probeOnly && results.length > 0)) {
    const profile = flat.map((br) => buildBranchProfile(br.representative.option, friends, earlyCutoffSlot));
    let beam: BeamState[] = [
      { choice: [], allowed: new Int32Array(words).fill(-1), dayBits: new Int32Array(7), physicalDays: 0, earlyTicks: 0, friendHits: 0, value: 0 },
    ];
    for (let depth = 0; depth < depthCount && beam.length > 0; depth++) {
      const candidates: Array<{ parent: BeamState; x: number; value: number }> = [];
      for (const parent of beam) {
        for (let x = depthStart[depth]!; x < depthStart[depth + 1]!; x++) {
          if ((parent.allowed[x >> 5]! & (1 << (x & 31))) === 0) continue;
          candidates.push({ parent, x, value: partialValue(parent, profile[x]!, weights) });
        }
      }
      candidates.sort((a, b) => b.value - a.value);
      const nextBeam: BeamState[] = [];
      for (const { parent, x, value } of candidates) {
        if (nextBeam.length >= BEAM_WIDTH) break;
        const c = compat[x]!;
        const allowed = new Int32Array(words);
        for (let w = 0; w < words; w++) allowed[w] = parent.allowed[w]! & c[w]!;
        if (!remainingFeasible(allowed, depth)) continue;
        const p = profile[x]!;
        const dayBits = parent.dayBits.slice();
        for (let d = 0; d < 7; d++) dayBits[d]! |= p.dayBits[d]!;
        nextBeam.push({
          choice: [...parent.choice, x],
          allowed,
          dayBits,
          physicalDays: parent.physicalDays | p.physicalDays,
          earlyTicks: parent.earlyTicks + p.earlyTicks,
          friendHits: parent.friendHits + p.friendHits,
          value,
        });
      }
      beam = nextBeam;
    }
    for (const state of beam) {
      if (state.choice.length === depthCount) submit(state.choice);
    }
    uniqueShapes = Math.max(uniqueShapes, results.length);
    rawCombinations = Math.max(rawCombinations, uniqueShapes);
  }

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
