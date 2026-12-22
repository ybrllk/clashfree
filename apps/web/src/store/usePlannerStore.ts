import {
  DEFAULT_DEMO_SELECTED_CODES,
  DEFAULT_TRIMESTER,
  DEFAULT_WEIGHTS,
  UTAR_DEMO_COURSES,
  diffCatalogAgainstVerified,
  findClosestPlanIndex,
  mergeCourseCatalogs,
  type ClashExplanation,
  type Course,
  type DayIndex,
  type FriendTimetable,
  type GroupedTimetable,
  type RelaxationSuggestion,
  type SolveStats,
  type SlotOption,
  type SolverWeights,
  type VerificationReport,
} from '@clashfree/core';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createPlannerStorage } from './persistStorage';

export type ActiveTab = 'planner' | 'compare' | 'panic';
export type PlanSlotKey = 'A' | 'B' | 'C';

export interface SavedPlanBookmark {
  key: PlanSlotKey;
  label: string;
  savedAt: string;
  timetable: GroupedTimetable;
}

export interface PlanChange {
  componentId: string;
  from: string;
  to: string;
}

export interface PendingQrCalendar {
  friend: FriendTimetable;
  startDate: string;
  skipHolidays: boolean;
}

export interface PlannerPersistedState {
  trimesterLabel: string;
  semesterStartDate: string; // YYYY-MM-DD (Monday of Week 1)
  /** Leave public holidays out of calendar exports (off unless the student turns it on) */
  skipHolidays: boolean;
  lastExtensionSyncAt: string | null;
  catalog: Course[];
  selectedCourseCodes: string[];
  blockedCells: string[];
  pinnedSlots: Record<string, string>;
  fullSlots: string[];
  registeredSlots: Record<string, string>; // Panic Mode confirmed registered slots
  onlineOnlyDays: DayIndex[];
  weights: SolverWeights;
  savedPlans: Partial<Record<PlanSlotKey, SavedPlanBookmark>>;
  friends: FriendTimetable[];
  theme: 'light' | 'dark';
  showGhostAlts: boolean;
  showFriendOverlay: boolean;
}

interface PlannerRuntimeState {
  activeTab: ActiveTab;
  selectedPlanIndex: number;
  /** Plan the student was looking at; the next solve lands on the plan closest to it */
  anchorPlan: GroupedTimetable | null;
  /** What the last pin / register / "Slot Full!" changed in the timetable on screen */
  planChanges: PlanChange[];
  solving: boolean;
  timetables: GroupedTimetable[];
  stats: SolveStats | null;
  explanation: ClashExplanation | null;
  toastMessage: string | null;
  extensionDetected: boolean;
  verificationReport: VerificationReport | null;
  pendingQrCalendar: PendingQrCalendar | null;
}

interface PlannerActions {
  setActiveTab: (tab: ActiveTab) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setShowGhostAlts: (show: boolean) => void;
  setShowFriendOverlay: (show: boolean) => void;
  setTrimesterLabel: (label: string) => void;
  setSemesterStartDate: (isoDate: string) => void;
  setSkipHolidays: (skip: boolean) => void;

  // Catalog & Course Selection
  toggleCourseSelection: (code: string) => void;
  setSelectedCourses: (codes: string[]) => void;
  importCourses: (courses: Course[], replaceCatalog?: boolean, autoSelectFirst?: boolean) => void;
  addManualCourse: (course: Course) => void;
  resetToDemoCatalog: () => void;

  // Hard Constraints
  toggleBlockedCell: (cellKey: string) => void;
  setBlockedCellsBatch: (cellKeys: string[], block: boolean) => void;
  clearBlockedCells: () => void;
  toggleOnlineOnlyDay: (day: DayIndex) => void;
  pinSlot: (componentId: string, optionId: string) => void;
  unpinSlot: (componentId: string) => void;
  markSlotFull: (optionId: string, componentId?: string) => void;
  restoreFullSlot: (optionId: string) => void;
  toggleRegisteredSlot: (componentId: string, optionId: string) => void;
  clearAllConstraints: () => void;
  applyRelaxation: (suggestion: RelaxationSuggestion) => void;

  // Weights & Plans
  setWeight: (key: keyof SolverWeights, value: number) => void;
  setWeights: (weights: SolverWeights) => void;
  setSelectedPlanIndex: (index: number) => void;
  stepPlan: (delta: number) => void;
  savePlanBookmark: (key: PlanSlotKey, timetable: GroupedTimetable) => void;
  removePlanBookmark: (key: PlanSlotKey) => void;
  /** Selects and pins a saved plan. Returns the classes that are no longer offered, if any. */
  loadPlan: (timetable: GroupedTimetable) => string[];

  // Friends
  addFriend: (friend: FriendTimetable) => void;
  toggleFriendVisible: (id: string) => void;
  removeFriend: (id: string) => void;

  // Worker output & UI notices
  setSolving: (solving: boolean) => void;
  setSolveOutput: (timetables: GroupedTimetable[], stats: SolveStats, explanation: ClashExplanation | null) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
  markExtensionSynced: (verifiedAt: string, trimesterLabel?: string) => void;
  setExtensionDetected: (detected: boolean) => void;
  applyVerifiedUnitRegSync: (courses: Course[], verifiedAt: string, trimesterLabel?: string) => void;
  dismissVerificationReport: () => void;
  setPendingQrCalendar: (payload: PendingQrCalendar | null) => void;
}

export type PlannerStore = PlannerPersistedState & PlannerRuntimeState & PlannerActions;

/** Above this many courses a catalog is a faculty-wide list, not the student's own picks */
const AUTO_SELECT_LIMIT = 8;

/** The view goes back to the best-ranked plan (new courses, new preferences) */
const SHOW_BEST = { selectedPlanIndex: 0, anchorPlan: null, planChanges: [] };

/** The view stays on the current timetable, changing as little as possible (pin, register, full) */
function stayOnPlan(s: PlannerStore): Pick<PlannerRuntimeState, 'anchorPlan'> {
  return { anchorPlan: s.anchorPlan ?? s.timetables[s.selectedPlanIndex] ?? null };
}

const slotLabel = (slot: SlotOption): string => `${slot.group} (#${slot.slotNumber})`;

function diffPlans(before: GroupedTimetable, after: GroupedTimetable): PlanChange[] {
  const old = new Map(before.slots.map((slot) => [slot.componentId, slot]));
  return after.slots.flatMap((slot) => {
    const prev = old.get(slot.componentId);
    return prev && prev.id !== slot.id
      ? [{ componentId: slot.componentId, from: slotLabel(prev), to: slotLabel(slot) }]
      : [];
  });
}

/** Drops pins / registered / full marks that point at slots missing from the new catalog. */
function pruneSlotRefs(
  catalog: Course[],
  s: Pick<PlannerPersistedState, 'pinnedSlots' | 'registeredSlots' | 'fullSlots'>
): Pick<PlannerPersistedState, 'pinnedSlots' | 'registeredSlots' | 'fullSlots'> {
  const ids = new Set(catalog.flatMap((c) => c.components.flatMap((g) => g.options.map((o) => o.id))));
  const keep = (refs: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(refs).filter(([, id]) => ids.has(id)));
  return {
    pinnedSlots: keep(s.pinnedSlots),
    registeredSlots: keep(s.registeredSlots),
    fullSlots: s.fullSlots.filter((id) => ids.has(id)),
  };
}

/** Courses the student typed in by hand survive an import or sync (the incoming version wins on a tie). */
function withManualCourses(current: Course[], incoming: Course[]): Course[] {
  return mergeCourseCatalogs(current.filter((c) => c.source === 'manual'), incoming);
}

/** The student's own picks. The untouched demo selection from the first visit doesn't count as one. */
function ownSelection(s: PlannerPersistedState): string[] {
  const isUntouchedDemo =
    s.catalog.every((c) => c.source === 'demo') &&
    s.selectedCourseCodes.length === DEFAULT_DEMO_SELECTED_CODES.length &&
    s.selectedCourseCodes.every((c) => DEFAULT_DEMO_SELECTED_CODES.includes(c));
  return isUntouchedDemo ? [] : s.selectedCourseCodes;
}

function selectionAfterImport(kept: string[], incoming: Course[]): string[] {
  if (kept.length > 0) return kept;
  return incoming.length <= AUTO_SELECT_LIMIT ? incoming.map((c) => c.code) : [];
}

function prefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
}

/** Upgrades data saved by earlier versions of the app. */
export function migratePlannerState(persisted: unknown, version: number): PlannerPersistedState {
  const state = persisted as PlannerPersistedState;
  if (version < 1 && state.semesterStartDate === '2027-01-18') {
    // v0 shipped the wrong Week 1 date. Any other value was chosen by the student.
    return { ...state, semesterStartDate: DEFAULT_TRIMESTER.week1Monday };
  }
  return state;
}

const STORAGE_KEY = 'clashfree-workspace-v1';

const plannerStorage = createPlannerStorage<PlannerPersistedState>(() =>
  usePlannerStore.getState().showToast('Browser storage is full, so your latest changes may not be saved')
);

export const usePlannerStore = create<PlannerStore>()(
  persist(
    (set, get) => ({
      trimesterLabel: 'UTAR · Jan 2027 (Demo)',
      semesterStartDate: DEFAULT_TRIMESTER.week1Monday,
      skipHolidays: false,
      lastExtensionSyncAt: null,
      catalog: UTAR_DEMO_COURSES,
      selectedCourseCodes: DEFAULT_DEMO_SELECTED_CODES,
      blockedCells: [],
      pinnedSlots: {},
      fullSlots: [],
      registeredSlots: {},
      onlineOnlyDays: [],
      weights: DEFAULT_WEIGHTS,
      savedPlans: {},
      friends: [],
      theme: prefersDark() ? 'dark' : 'light',
      showGhostAlts: true,
      showFriendOverlay: true,

      activeTab: 'planner',
      selectedPlanIndex: 0,
      anchorPlan: null,
      planChanges: [],
      solving: false,
      timetables: [],
      stats: null,
      explanation: null,
      toastMessage: null,
      extensionDetected: false,
      verificationReport: null,
      pendingQrCalendar: null,

      setActiveTab: (activeTab) => set({ activeTab }),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
      setShowGhostAlts: (showGhostAlts) => set({ showGhostAlts }),
      setShowFriendOverlay: (showFriendOverlay) => set({ showFriendOverlay }),
      setTrimesterLabel: (trimesterLabel) => set({ trimesterLabel }),
      setSemesterStartDate: (semesterStartDate) => set({ semesterStartDate }),
      setSkipHolidays: (skipHolidays) => set({ skipHolidays }),

      toggleCourseSelection: (code) =>
        set((s) => {
          const exists = s.selectedCourseCodes.includes(code);
          const next = exists
            ? s.selectedCourseCodes.filter((c) => c !== code)
            : [...s.selectedCourseCodes, code];
          return { selectedCourseCodes: next, ...SHOW_BEST };
        }),

      setSelectedCourses: (codes) =>
        set((s) => {
          const validCodes = new Set(s.catalog.map((c) => c.code));
          const filtered = Array.from(new Set(codes)).filter((c) => validCodes.has(c));
          return { selectedCourseCodes: filtered, ...SHOW_BEST };
        }),

      importCourses: (incoming, replaceCatalog = false, autoSelectFirst = true) =>
        set((s) => {
          const nextCatalog = replaceCatalog ? withManualCourses(s.catalog, incoming) : mergeCourseCatalogs(s.catalog, incoming);
          const validCodes = new Set(nextCatalog.map((c) => c.code));
          const kept = (replaceCatalog ? ownSelection(s) : s.selectedCourseCodes).filter((c) => validCodes.has(c));
          return {
            catalog: nextCatalog,
            selectedCourseCodes: autoSelectFirst ? selectionAfterImport(kept, incoming) : kept,
            ...pruneSlotRefs(nextCatalog, s),
            // An imported file is not a live UnitReg check
            lastExtensionSyncAt: null,
            verificationReport: null,
            ...SHOW_BEST,
          };
        }),

      addManualCourse: (course) =>
        set((s) => {
          const nextCatalog = mergeCourseCatalogs(s.catalog, [course]);
          const nextSelected = s.selectedCourseCodes.includes(course.code)
            ? s.selectedCourseCodes
            : [...s.selectedCourseCodes, course.code];
          return { catalog: nextCatalog, selectedCourseCodes: nextSelected, ...pruneSlotRefs(nextCatalog, s), ...SHOW_BEST };
        }),

      resetToDemoCatalog: () =>
        set({
          trimesterLabel: 'UTAR · Jan 2027 (Demo)',
          catalog: UTAR_DEMO_COURSES,
          selectedCourseCodes: DEFAULT_DEMO_SELECTED_CODES,
          blockedCells: [],
          pinnedSlots: {},
          fullSlots: [],
          registeredSlots: {},
          onlineOnlyDays: [],
          lastExtensionSyncAt: null,
          verificationReport: null,
          ...SHOW_BEST,
        }),

      toggleBlockedCell: (cellKey) =>
        set((s) => {
          const has = s.blockedCells.includes(cellKey);
          return {
            blockedCells: has
              ? s.blockedCells.filter((c) => c !== cellKey)
              : [...s.blockedCells, cellKey],
            ...SHOW_BEST,
          };
        }),

      setBlockedCellsBatch: (cellKeys, block) =>
        set((s) => {
          const setObj = new Set(s.blockedCells);
          for (const k of cellKeys) {
            if (block) setObj.add(k);
            else setObj.delete(k);
          }
          return { blockedCells: Array.from(setObj), ...SHOW_BEST };
        }),

      clearBlockedCells: () => set({ blockedCells: [], ...SHOW_BEST }),

      toggleOnlineOnlyDay: (day) =>
        set((s) => {
          const has = s.onlineOnlyDays.includes(day);
          return {
            onlineOnlyDays: has
              ? s.onlineOnlyDays.filter((d) => d !== day)
              : [...s.onlineOnlyDays, day],
            ...SHOW_BEST,
          };
        }),

      pinSlot: (componentId, optionId) =>
        set((s) => ({
          pinnedSlots: { ...s.pinnedSlots, [componentId]: optionId },
          fullSlots: s.fullSlots.filter((id) => id !== optionId),
          ...stayOnPlan(s),
        })),

      unpinSlot: (componentId) =>
        set((s) => {
          const nextPinned = { ...s.pinnedSlots };
          delete nextPinned[componentId];
          const nextReg = { ...s.registeredSlots };
          delete nextReg[componentId];
          return { pinnedSlots: nextPinned, registeredSlots: nextReg, ...stayOnPlan(s) };
        }),

      markSlotFull: (optionId, componentId) =>
        set((s) => {
          const nextPinned = { ...s.pinnedSlots };
          const nextReg = { ...s.registeredSlots };
          if (componentId && nextPinned[componentId] === optionId) {
            delete nextPinned[componentId];
          }
          if (componentId && nextReg[componentId] === optionId) {
            delete nextReg[componentId];
          }
          const nextFull = s.fullSlots.includes(optionId) ? s.fullSlots : [...s.fullSlots, optionId];
          return {
            fullSlots: nextFull,
            pinnedSlots: nextPinned,
            registeredSlots: nextReg,
            ...stayOnPlan(s),
          };
        }),

      restoreFullSlot: (optionId) =>
        set((s) => ({
          fullSlots: s.fullSlots.filter((id) => id !== optionId),
          ...stayOnPlan(s),
        })),

      toggleRegisteredSlot: (componentId, optionId) =>
        set((s) => {
          const isReg = s.registeredSlots[componentId] === optionId;
          const nextReg = { ...s.registeredSlots };
          const nextPinned = { ...s.pinnedSlots };
          if (isReg) {
            delete nextReg[componentId];
            delete nextPinned[componentId];
          } else {
            nextReg[componentId] = optionId;
            nextPinned[componentId] = optionId;
          }
          return {
            registeredSlots: nextReg,
            pinnedSlots: nextPinned,
            fullSlots: s.fullSlots.filter((id) => id !== optionId),
            ...stayOnPlan(s),
          };
        }),

      clearAllConstraints: () =>
        set((s) => ({
          blockedCells: [],
          // Registered classes are facts on UnitReg, not preferences: they stay locked
          pinnedSlots: { ...s.registeredSlots },
          fullSlots: [],
          onlineOnlyDays: [],
          ...SHOW_BEST,
        })),

      applyRelaxation: (suggestion) =>
        set((s) => {
          const p = suggestion.payload;
          let blockedCells = s.blockedCells;
          let fullSlots = s.fullSlots;
          const pinnedSlots = { ...s.pinnedSlots };
          const registeredSlots = { ...s.registeredSlots };
          let selectedCourseCodes = s.selectedCourseCodes;

          if (p.blockedCellsToRemove) {
            const rem = new Set(p.blockedCellsToRemove);
            blockedCells = blockedCells.filter((c) => !rem.has(c));
          }
          if (p.fullSlotToRestore) {
            fullSlots = fullSlots.filter((id) => id !== p.fullSlotToRestore);
          }
          if (p.pinnedComponentToUnpin) {
            delete pinnedSlots[p.pinnedComponentToUnpin];
            delete registeredSlots[p.pinnedComponentToUnpin];
          }
          for (const compId of p.pinnedComponentsToUnpin ?? []) delete pinnedSlots[compId];
          const onlineOnlyDays =
            p.onlineOnlyDayToAllow === undefined
              ? s.onlineOnlyDays
              : s.onlineOnlyDays.filter((d) => d !== p.onlineOnlyDayToAllow);
          if (p.courseCodeToDrop) {
            selectedCourseCodes = selectedCourseCodes.filter((c) => c !== p.courseCodeToDrop);
          }

          return {
            blockedCells,
            fullSlots,
            pinnedSlots,
            registeredSlots,
            onlineOnlyDays,
            selectedCourseCodes,
            ...stayOnPlan(s),
          };
        }),

      setWeight: (key, value) =>
        set((s) => ({ weights: { ...s.weights, [key]: value }, ...SHOW_BEST })),

      setWeights: (weights) => set({ weights, ...SHOW_BEST }),

      setSelectedPlanIndex: (selectedPlanIndex) => set({ selectedPlanIndex, anchorPlan: null, planChanges: [] }),

      stepPlan: (delta) => {
        const { timetables, selectedPlanIndex } = get();
        if (timetables.length === 0) return;
        const next = (selectedPlanIndex + delta + timetables.length) % timetables.length;
        set({ selectedPlanIndex: next, anchorPlan: null, planChanges: [] });
      },

      savePlanBookmark: (key, timetable) =>
        set((s) => ({
          savedPlans: {
            ...s.savedPlans,
            [key]: {
              key,
              label: `Plan ${key}`,
              savedAt: new Date().toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
              timetable,
            },
          },
        })),

      removePlanBookmark: (key) =>
        set((s) => {
          const next = { ...s.savedPlans };
          delete next[key];
          return { savedPlans: next };
        }),

      loadPlan: (timetable) => {
        const s = get();
        const offered = new Set(s.catalog.flatMap((c) => c.components.flatMap((g) => g.options.map((o) => o.id))));
        const missing = timetable.slots.filter((slot) => !offered.has(slot.id));
        if (missing.length > 0) return missing.map((slot) => `${slot.courseCode} ${slot.group}`);

        const planIds = new Set(timetable.slots.map((slot) => slot.id));
        const planCells = new Set(
          timetable.slots.flatMap((slot) =>
            slot.meetings.flatMap((m) =>
              Array.from({ length: m.endSlot - m.startSlot }, (_, i) => `${m.day}-${m.startSlot + i}`)
            )
          )
        );
        const campusDays = new Set(
          timetable.slots.filter((slot) => slot.mode !== 'online').flatMap((slot) => slot.meetings.map((m) => m.day))
        );
        const registeredCodes = Object.keys(s.registeredSlots).map((id) => id.split(':')[0]!);
        set({
          selectedCourseCodes: Array.from(new Set([...timetable.slots.map((slot) => slot.courseCode), ...registeredCodes])),
          pinnedSlots: {
            ...Object.fromEntries(timetable.slots.map((slot) => [slot.componentId, slot.id])),
            ...s.registeredSlots,
          },
          // Filters that would rule the chosen plan out are lifted, the rest stay
          fullSlots: s.fullSlots.filter((id) => !planIds.has(id)),
          blockedCells: s.blockedCells.filter((c) => !planCells.has(c)),
          onlineOnlyDays: s.onlineOnlyDays.filter((d) => !campusDays.has(d)),
          anchorPlan: timetable,
        });
        return [];
      },

      addFriend: (friend) =>
        set((s) => ({
          // Opening the same link again updates that friend instead of adding a twin
          friends: [
            ...s.friends.filter((f) => f.name !== friend.name || JSON.stringify(f.slots) !== JSON.stringify(friend.slots)),
            friend,
          ],
          showFriendOverlay: true,
          weights: s.weights.friendSync === 0 ? { ...s.weights, friendSync: 35 } : s.weights,
        })),

      toggleFriendVisible: (id) =>
        set((s) => ({
          friends: s.friends.map((f) => (f.id === id ? { ...f, visible: !f.visible } : f)),
        })),

      removeFriend: (id) =>
        set((s) => ({
          friends: s.friends.filter((f) => f.id !== id),
        })),

      setSolving: (solving) => set({ solving }),

      setSolveOutput: (timetables, stats, explanation) =>
        set((s) => {
          const anchor = s.anchorPlan;
          const selectedPlanIndex = anchor
            ? findClosestPlanIndex(timetables, anchor.shapeKey)
            : s.selectedPlanIndex >= timetables.length
              ? 0
              : s.selectedPlanIndex;
          const plan = timetables[selectedPlanIndex];
          return {
            solving: false,
            timetables,
            stats,
            explanation,
            selectedPlanIndex,
            planChanges: !plan ? [] : anchor ? diffPlans(anchor, plan) : s.planChanges,
            // With 0 plans, remember where the student was until a fix brings plans back
            anchorPlan: plan ? null : anchor,
          };
        }),

      showToast: (toastMessage) => set({ toastMessage }),
      clearToast: () => set({ toastMessage: null }),

      markExtensionSynced: (verifiedAt, trimesterLabel) =>
        set((s) => ({
          lastExtensionSyncAt: verifiedAt,
          trimesterLabel: trimesterLabel ?? s.trimesterLabel,
        })),

      setExtensionDetected: (extensionDetected) => set({ extensionDetected }),

      applyVerifiedUnitRegSync: (verifiedCourses, verifiedAt, trimesterLabel) =>
        set((s) => {
          // An older extension can resend the sync we already have on every page load
          if (verifiedAt === s.lastExtensionSyncAt) return {};
          const catalog = withManualCourses(s.catalog, verifiedCourses);
          const manualCodes = new Set(catalog.filter((c) => c.source === 'manual').map((c) => c.code));
          const mine = ownSelection(s);
          const report = diffCatalogAgainstVerified(
            s.catalog,
            mine.filter((c) => !manualCodes.has(c)),
            s.pinnedSlots,
            verifiedCourses,
            verifiedAt
          );
          const validCodes = new Set(catalog.map((c) => c.code));
          return {
            catalog,
            selectedCourseCodes: selectionAfterImport(mine.filter((c) => validCodes.has(c)), verifiedCourses),
            ...pruneSlotRefs(catalog, s),
            lastExtensionSyncAt: verifiedAt,
            trimesterLabel: trimesterLabel ?? `UTAR UnitReg Verified (${verifiedCourses.length} courses)`,
            verificationReport: report,
            ...SHOW_BEST,
          };
        }),

      dismissVerificationReport: () => set({ verificationReport: null }),
      setPendingQrCalendar: (pendingQrCalendar) => set({ pendingQrCalendar }),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      migrate: migratePlannerState,
      storage: plannerStorage,
      partialize: (state) => ({
        trimesterLabel: state.trimesterLabel,
        semesterStartDate: state.semesterStartDate,
        skipHolidays: state.skipHolidays,
        lastExtensionSyncAt: state.lastExtensionSyncAt,
        catalog: state.catalog,
        selectedCourseCodes: state.selectedCourseCodes,
        blockedCells: state.blockedCells,
        pinnedSlots: state.pinnedSlots,
        fullSlots: state.fullSlots,
        registeredSlots: state.registeredSlots,
        onlineOnlyDays: state.onlineOnlyDays,
        weights: state.weights,
        savedPlans: state.savedPlans,
        friends: state.friends,
        theme: state.theme,
        showGhostAlts: state.showGhostAlts,
        showFriendOverlay: state.showFriendOverlay,
      }),
    }
  )
);

/** Takes over what another ClashFree tab saved, so the two tabs don't erase each other's changes. */
export function syncFromOtherTab(): void {
  if (!plannerStorage.changedElsewhere(STORAGE_KEY)) return;
  const view = stayOnPlan(usePlannerStore.getState());
  void usePlannerStore.persist.rehydrate();
  usePlannerStore.setState(view);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) syncFromOtherTab();
  });
  // A sleeping tab can miss the event, so look again when the student comes back to it
  window.addEventListener('pageshow', syncFromOtherTab);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncFromOtherTab();
  });
}
