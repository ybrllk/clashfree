import { describe, expect, it } from 'vitest';
import { DEFAULT_DEMO_SELECTED_CODES, UTAR_DEMO_COURSES } from '../demo/utarDemoData.js';
import { explainClashes } from '../solver/clashExplainer.js';
import { DEFAULT_WEIGHTS, PREFERENCE_PRESETS } from '../solver/scorer.js';
import { solveTimetables } from '../solver/solver.js';
import type { FriendTimetable, SolverConstraints } from '../types.js';

const DEMO_4 = UTAR_DEMO_COURSES.filter((c) => DEFAULT_DEMO_SELECTED_CODES.includes(c.code));

const EMPTY_CONSTRAINTS: SolverConstraints = {
  blockedCells: [],
  pinnedSlots: {},
  fullSlots: [],
};

describe('MRV week-aware solver & clash explainer', () => {
  it('solves the 4-course UTAR demo dataset and allows odd/even Tuesday co-scheduling', () => {
    const res = solveTimetables(DEMO_4, EMPTY_CONSTRAINTS, DEFAULT_WEIGHTS);
    expect(res.timetables.length).toBeGreaterThan(0);
    expect(res.stats.rawCombinations).toBeGreaterThan(res.stats.uniqueShapes); // Shape collapsing worked!

    // Confirm at least one valid timetable pairs Odd-week UCCD2044 P1/P2 with Even-week UECS2053 T1/T2 on Tue 10-12
    const hasOddEvenPair = res.timetables.some((tt) => {
      const oopP = tt.slots.find((s) => s.componentId === 'UCCD2044:P');
      const dsT = tt.slots.find((s) => s.componentId === 'UECS2053:T');
      return oopP?.group === 'P1' && dsT?.group === 'T1';
    });
    expect(hasOddEvenPair).toBe(true);

    // Confirm equivalent backup groups (P1 & P2) were preserved under the same shape
    const oddEvenTT = res.timetables.find((tt) =>
      tt.slots.some((s) => s.componentId === 'UCCD2044:P' && s.group === 'P1')
    )!;
    expect(oddEvenTT.equivalentGroups['UCCD2044:P']!.length).toBe(2);
  });

  it('respects Registration Panic Mode (Mark Full + Pin Registered)', () => {
    const initial = solveTimetables(DEMO_4, EMPTY_CONSTRAINTS, DEFAULT_WEIGHTS);
    const best = initial.timetables[0]!;
    const pinnedSlot = best.slots[0]!;
    const fullSlot = best.slots[1]!;

    const panicRes = solveTimetables(
      DEMO_4,
      {
        blockedCells: [],
        pinnedSlots: { [pinnedSlot.componentId]: pinnedSlot.id },
        fullSlots: [fullSlot.id],
      },
      DEFAULT_WEIGHTS
    );

    expect(panicRes.timetables.length).toBeGreaterThan(0);
    for (const tt of panicRes.timetables) {
      expect(tt.slots.some((s) => s.id === pinnedSlot.id)).toBe(true);
      expect(tt.slots.some((s) => s.id === fullSlot.id)).toBe(false);
    }
  });

  it('boosts timetables matching a friend schedule when Friend Sync weight is high', () => {
    const targetPlan = solveTimetables(DEMO_4, EMPTY_CONSTRAINTS, PREFERENCE_PRESETS[1]!.weights).timetables[0]!;
    const friend: FriendTimetable = {
      id: 'f1',
      name: 'Alice',
      visible: true,
      slots: targetPlan.slots.map((s) => ({
        courseCode: s.courseCode,
        courseName: s.courseName,
        type: s.type,
        group: s.group,
        slotNumber: s.slotNumber,
        mode: s.mode,
        meetings: s.meetings,
      })),
    };

    const friendWeights = { campusDays: 0, avoidEarly: 0, protectLunch: 0, minimizeGaps: 0, friendSync: 100 };
    const res = solveTimetables(DEMO_4, EMPTY_CONSTRAINTS, friendWeights, [friend]);
    expect(res.timetables[0]!.score.sharedFriendSlots).toBe(targetPlan.slots.length);
  });

  it('produces actionable Minimal-Relaxation suggestions when 0 timetables match', () => {
    // Mark all UCCD2044:L slots full so 0 solutions exist
    const oopLecIds = DEMO_4.find((c) => c.code === 'UCCD2044')!
      .components.find((g) => g.type === 'L')!
      .options.map((o) => o.id);

    const constraints: SolverConstraints = {
      blockedCells: [],
      pinnedSlots: {},
      fullSlots: oopLecIds,
    };

    const res = solveTimetables(DEMO_4, constraints, DEFAULT_WEIGHTS);
    expect(res.timetables).toHaveLength(0);

    const explanation = explainClashes(DEMO_4, constraints, DEFAULT_WEIGHTS);
    expect(explanation.zeroDomainComponents.some((z) => z.componentId === 'UCCD2044:L')).toBe(true);
    expect(explanation.suggestions.some((s) => s.kind === 'restore-full' && s.recoveredShapes > 0)).toBe(true);
  });
});
