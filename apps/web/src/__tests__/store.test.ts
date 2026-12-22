import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DEMO_SELECTED_CODES,
  UTAR_DEMO_COURSES,
  buildManualCourse,
  solveTimetables,
  type Course,
} from '@clashfree/core';

const disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => disk.get(k) ?? null,
  setItem: (k: string, v: string) => void disk.set(k, v),
  removeItem: (k: string) => void disk.delete(k),
});

const { migratePlannerState, syncFromOtherTab, usePlannerStore } = await import('../store/usePlannerStore');
const { createPlannerStorage } = await import('../store/persistStorage');
const { APPLE_COURSE_PALETTE, getCourseColor } = await import('../styles/colors');
const { groupPdfItemsIntoLines } = await import('../utils/structureReader');

const initial = usePlannerStore.getState();
const store = () => usePlannerStore.getState();

/** Stands in for the Web Worker */
function solve(): void {
  const s = store();
  const picked = new Set(s.selectedCourseCodes);
  const res = solveTimetables(s.catalog.filter((c) => picked.has(c.code)), s, s.weights, s.friends);
  s.setSolveOutput(res.timetables, res.stats, null);
}
const current = () => store().timetables[store().selectedPlanIndex]!;
const asSource = (courses: Course[], source: Course['source']): Course[] => courses.map((c) => ({ ...c, source }));

const manual = buildManualCourse({
  code: 'MANU1000',
  name: 'My Own',
  creditHours: 2,
  slots: [{ type: 'L', group: 'L1', slotNumber: '1', mode: 'online', day: 5, startTime: '09:00', endTime: '10:00', weeks: '1-14', room: '' }],
}).course!;

beforeEach(() => {
  usePlannerStore.setState(initial, true);
  solve();
});

describe('saved data upgrade', () => {
  it('fixes only the wrong default Week 1 date', () => {
    const old = { ...initial, semesterStartDate: '2027-01-18' };
    expect(migratePlannerState(old, 0).semesterStartDate).toBe('2027-01-25');
    expect(migratePlannerState({ ...old, semesterStartDate: '2027-06-07' }, 0).semesterStartDate).toBe('2027-06-07');
    expect(migratePlannerState(old, 1).semesterStartDate).toBe('2027-01-18');
  });
  it('leaves holidays in calendar exports by default', () => {
    expect(initial.skipHolidays).toBe(false);
  });
});

describe('registration day', () => {
  it('stays on the same timetable while classes are registered one by one', () => {
    store().setSelectedPlanIndex(6);
    const plan = current();
    for (const slot of plan.slots) {
      store().toggleRegisteredSlot(slot.componentId, slot.id);
      solve();
      expect(current().shapeKey).toBe(plan.shapeKey);
    }
    expect(store().planChanges).toEqual([]);
  });

  it('reports what changed when a slot is full and keeps registered classes', () => {
    store().setSelectedPlanIndex(4);
    const [first, second] = current().slots as [ReturnType<typeof current>['slots'][0], ReturnType<typeof current>['slots'][0]];
    store().toggleRegisteredSlot(first.componentId, first.id);
    solve();
    store().markSlotFull(second.id, second.componentId);
    solve();
    expect(current().slots.find((s) => s.componentId === first.componentId)!.id).toBe(first.id);
    expect(store().planChanges.map((c) => c.componentId)).toContain(second.componentId);
  });

  it('keeps registered classes locked when all filters are cleared', () => {
    const [a, b] = current().slots as [ReturnType<typeof current>['slots'][0], ReturnType<typeof current>['slots'][0]];
    store().toggleRegisteredSlot(a.componentId, a.id);
    store().pinSlot(b.componentId, b.id);
    store().setBlockedCellsBatch(['0-2'], true);
    store().clearAllConstraints();
    expect(store().pinnedSlots).toEqual({ [a.componentId]: a.id });
    expect(store().blockedCells).toEqual([]);
  });

  it('loads a saved plan even after courses and filters changed', () => {
    store().setSelectedPlanIndex(3);
    const plan = current();
    store().setSelectedCourses([DEFAULT_DEMO_SELECTED_CODES[0]!]);
    store().setBlockedCellsBatch(plan.slots.flatMap((s) => s.meetings.map((m) => `${m.day}-${m.startSlot}`)), true);
    solve();
    expect(store().loadPlan(plan)).toEqual([]);
    solve();
    expect(current().shapeKey).toBe(plan.shapeKey);
  });

  it('refuses a saved plan whose class is no longer offered', () => {
    const plan = current();
    const gone = plan.slots[0]!.courseCode;
    usePlannerStore.setState({ catalog: store().catalog.filter((c) => c.code !== gone) });
    expect(store().loadPlan(plan).length).toBeGreaterThan(0);
  });
});

describe('importing and syncing courses', () => {
  const real = asSource(UTAR_DEMO_COURSES, 'utar-unitreg');

  it('starts a small first import with its own courses, not the demo picks', () => {
    store().importCourses(real.slice(0, 2), true, true);
    expect(store().selectedCourseCodes).toEqual(real.slice(0, 2).map((c) => c.code));
  });

  it('asks the student to pick when a whole faculty is loaded', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...real[0]!, code: `UECS${1000 + i}` }));
    store().importCourses(many, true, true);
    expect(store().selectedCourseCodes).toEqual([]);
  });

  it('keeps manual courses, picks and pins through a UnitReg sync, once', () => {
    store().addManualCourse(manual);
    const picks = [...store().selectedCourseCodes];
    solve();
    const slot = current().slots.find((s) => s.courseCode !== 'MANU1000')!;
    store().pinSlot(slot.componentId, slot.id);
    store().applyVerifiedUnitRegSync(real, '2026-12-22T01:00:00.000Z');
    expect(store().catalog.map((c) => c.code)).toContain('MANU1000');
    expect(store().selectedCourseCodes).toEqual(picks);
    expect(store().pinnedSlots[slot.componentId]).toBe(slot.id);

    store().setSelectedCourses(['MANU1000']);
    store().applyVerifiedUnitRegSync(real, '2026-12-22T01:00:00.000Z');
    expect(store().selectedCourseCodes).toEqual(['MANU1000']);
  });

  it('drops pins that point at slots the new catalog no longer has', () => {
    const slot = current().slots[0]!;
    store().pinSlot(slot.componentId, slot.id);
    store().importCourses(real.filter((c) => c.code !== slot.courseCode), true, true);
    expect(store().pinnedSlots).toEqual({});
  });
});

describe('browser storage', () => {
  it('writes once per burst, skips unchanged state and survives a full disk', () => {
    vi.useFakeTimers();
    const setItem = vi.spyOn(localStorage, 'setItem');
    const onError = vi.fn();
    const storage = createPlannerStorage<{ a: number }>(onError);
    for (let a = 1; a <= 5; a++) storage.setItem('t', { state: { a }, version: 1 });
    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(JSON.parse(disk.get('t')!)).toEqual({ state: { a: 5 }, version: 1 });
    storage.setItem('t', { state: { a: 5 }, version: 1 });
    vi.runAllTimers();
    expect(setItem).toHaveBeenCalledTimes(1);
    setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    storage.setItem('t', { state: { a: 6 }, version: 1 });
    vi.runAllTimers();
    expect(onError).toHaveBeenCalledTimes(1);
    setItem.mockRestore();
    vi.useRealTimers();
  });
});

describe('course colors', () => {
  it('never repeats a color among up to 8 selected courses', () => {
    const codes = Array.from({ length: APPLE_COURSE_PALETTE.length }, (_, i) => `UECS${1003 + i * 8}`);
    expect(new Set(codes.map((c) => getCourseColor(c, codes, 'light').solid)).size).toBe(codes.length);
  });
});

describe('PDF rows', () => {
  it('keeps a table row together when its cells differ slightly in height', () => {
    const at = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });
    expect(
      groupPdfItemsIntoLines([at('OOP', 90, 702.1), at('UCCD2044', 20, 701.9), at('UECS2053', 20, 686), at('DSA', 90, 687.5)])
    ).toEqual(['UCCD2044 OOP', 'UECS2053 DSA']);
  });
});

describe('two open tabs', () => {
  const KEY = 'clashfree-workspace-v1';
  /** The other tab saves its own copy of the workspace */
  function otherTabSaves(change: object): void {
    disk.set(KEY, JSON.stringify({ state: { ...JSON.parse(disk.get(KEY)!).state, ...change }, version: 1 }));
  }
  /** Changes something here and waits for the grouped write to reach the disk */
  async function save(): Promise<void> {
    store().toggleTheme();
    await vi.waitFor(() => expect(JSON.parse(disk.get(KEY) ?? '{"state":{}}').state.theme).toBe(store().theme));
  }

  it("keeps the other tab's change when this tab saves next", async () => {
    await save();
    otherTabSaves({ blockedCells: ['0-6'] });
    syncFromOtherTab();
    await save();
    expect(JSON.parse(disk.get(KEY)!).state.blockedCells).toEqual(['0-6']);
    expect(store().blockedCells).toEqual(['0-6']);
  });

  it('stays on the timetable being viewed', async () => {
    await save();
    const before = store().timetables[3]!;
    store().setSelectedPlanIndex(3);
    otherTabSaves({ weights: { campusDays: 0, avoidEarly: 100, protectLunch: 0, minimizeGaps: 0, friendSync: 0 } }); // new ranking
    syncFromOtherTab();
    solve();
    expect(current().shapeKey).toBe(before.shapeKey);
  });

  it('does nothing when the saved copy is our own', async () => {
    await save();
    const catalog = store().catalog;
    syncFromOtherTab();
    expect(store().catalog).toBe(catalog);
  });
});

describe('Panic Mode message', () => {
  it('drops the "class changed" note once no timetable is left', () => {
    usePlannerStore.setState({ planChanges: [{ componentId: 'X:L', from: 'L1', to: 'L2' }] });
    store().setSolveOutput([], { ...store().stats! }, null);
    expect(store().planChanges).toEqual([]);
  });
});
