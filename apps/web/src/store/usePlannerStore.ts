import {
  DEFAULT_DEMO_SELECTED_CODES,
  DEFAULT_WEIGHTS,
  UTAR_DEMO_COURSES,
  diffCatalogAgainstVerified,
  mergeCourseCatalogs,
  type ClashExplanation,
  type Course,
  type DayIndex,
  type FriendTimetable,
  type GroupedTimetable,
  type RelaxationSuggestion,
  type SolveStats,
  type SolverWeights,
  type VerificationReport,
} from '@clashfree/core';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ActiveTab = 'planner' | 'compare' | 'panic';
export type PlanSlotKey = 'A' | 'B' | 'C';

export interface SavedPlanBookmark {
  key: PlanSlotKey;
  label: string;
  savedAt: string;
  timetable: GroupedTimetable;
}

interface PlannerPersistedState {
  trimesterLabel: string;
  semesterStartDate: string; // YYYY-MM-DD (Monday of Week 1)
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
  solving: boolean;
  timetables: GroupedTimetable[];
  stats: SolveStats | null;
  explanation: ClashExplanation | null;
  toastMessage: string | null;
  lastExtensionSyncAt: string | null;
  extensionDetected: boolean;
  verificationReport: VerificationReport | null;
  pendingQrCalendar: { friend: FriendTimetable; startDate: string } | null;
}

interface PlannerActions {
  setActiveTab: (tab: ActiveTab) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setShowGhostAlts: (show: boolean) => void;
  setShowFriendOverlay: (show: boolean) => void;
  setTrimesterLabel: (label: string) => void;
  setSemesterStartDate: (isoDate: string) => void;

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
  setPendingQrCalendar: (payload: { friend: FriendTimetable; startDate: string } | null) => void;
}

export type PlannerStore = PlannerPersistedState & PlannerRuntimeState & PlannerActions;

export const usePlannerStore = create<PlannerStore>()(
  persist(
    (set, get) => ({
      trimesterLabel: 'UTAR · Jan 2027 (Demo)',
      semesterStartDate: '2027-01-18',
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
      theme: 'light',
      showGhostAlts: true,
      showFriendOverlay: true,

      activeTab: 'planner',
      selectedPlanIndex: 0,
      solving: false,
      timetables: [],
      stats: null,
      explanation: null,
      toastMessage: null,
      lastExtensionSyncAt: null,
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

      toggleCourseSelection: (code) =>
        set((s) => {
          const exists = s.selectedCourseCodes.includes(code);
          const next = exists
            ? s.selectedCourseCodes.filter((c) => c !== code)
            : [...s.selectedCourseCodes, code];
          return { selectedCourseCodes: next, selectedPlanIndex: 0 };
        }),

      setSelectedCourses: (codes) =>
        set((s) => {
          const validCodes = new Set(s.catalog.map((c) => c.code));
          const filtered = Array.from(new Set(codes)).filter((c) => validCodes.has(c));
          return { selectedCourseCodes: filtered, selectedPlanIndex: 0 };
        }),

      importCourses: (incoming, replaceCatalog = false, autoSelectFirst = true) =>
        set((s) => {
          const nextCatalog = replaceCatalog ? incoming : mergeCourseCatalogs(s.catalog, incoming);
          const validCodes = new Set(nextCatalog.map((c) => c.code));
          let nextSelected = s.selectedCourseCodes.filter((c) => validCodes.has(c));
          if (replaceCatalog || (autoSelectFirst && nextSelected.length === 0)) {
            nextSelected = incoming.slice(0, 5).map((c) => c.code);
          }
          return {
            catalog: nextCatalog,
            selectedCourseCodes: nextSelected,
            pinnedSlots: replaceCatalog ? {} : s.pinnedSlots,
            fullSlots: replaceCatalog ? [] : s.fullSlots,
            registeredSlots: replaceCatalog ? {} : s.registeredSlots,
            selectedPlanIndex: 0,
          };
        }),

      addManualCourse: (course) =>
        set((s) => {
          const nextCatalog = mergeCourseCatalogs(s.catalog, [course]);
          const nextSelected = s.selectedCourseCodes.includes(course.code)
            ? s.selectedCourseCodes
            : [...s.selectedCourseCodes, course.code];
          return { catalog: nextCatalog, selectedCourseCodes: nextSelected, selectedPlanIndex: 0 };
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
          selectedPlanIndex: 0,
        }),

      toggleBlockedCell: (cellKey) =>
        set((s) => {
          const has = s.blockedCells.includes(cellKey);
          return {
            blockedCells: has
              ? s.blockedCells.filter((c) => c !== cellKey)
              : [...s.blockedCells, cellKey],
            selectedPlanIndex: 0,
          };
        }),

      setBlockedCellsBatch: (cellKeys, block) =>
        set((s) => {
          const setObj = new Set(s.blockedCells);
          for (const k of cellKeys) {
            if (block) setObj.add(k);
            else setObj.delete(k);
          }
          return { blockedCells: Array.from(setObj), selectedPlanIndex: 0 };
        }),

      clearBlockedCells: () => set({ blockedCells: [], selectedPlanIndex: 0 }),

      toggleOnlineOnlyDay: (day) =>
        set((s) => {
          const has = s.onlineOnlyDays.includes(day);
          return {
            onlineOnlyDays: has
              ? s.onlineOnlyDays.filter((d) => d !== day)
              : [...s.onlineOnlyDays, day],
            selectedPlanIndex: 0,
          };
        }),

      pinSlot: (componentId, optionId) =>
        set((s) => ({
          pinnedSlots: { ...s.pinnedSlots, [componentId]: optionId },
          fullSlots: s.fullSlots.filter((id) => id !== optionId),
          selectedPlanIndex: 0,
        })),

      unpinSlot: (componentId) =>
        set((s) => {
          const nextPinned = { ...s.pinnedSlots };
          delete nextPinned[componentId];
          const nextReg = { ...s.registeredSlots };
          delete nextReg[componentId];
          return { pinnedSlots: nextPinned, registeredSlots: nextReg, selectedPlanIndex: 0 };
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
            selectedPlanIndex: 0,
          };
        }),

      restoreFullSlot: (optionId) =>
        set((s) => ({
          fullSlots: s.fullSlots.filter((id) => id !== optionId),
          selectedPlanIndex: 0,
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
            selectedPlanIndex: 0,
          };
        }),

      clearAllConstraints: () =>
        set({
          blockedCells: [],
          pinnedSlots: {},
          fullSlots: [],
          registeredSlots: {},
          onlineOnlyDays: [],
          selectedPlanIndex: 0,
        }),

      applyRelaxation: (suggestion) =>
        set((s) => {
          const p = suggestion.payload;
          let blockedCells = s.blockedCells;
          let fullSlots = s.fullSlots;
          let pinnedSlots = { ...s.pinnedSlots };
          let registeredSlots = { ...s.registeredSlots };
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
          if (p.courseCodeToDrop) {
            selectedCourseCodes = selectedCourseCodes.filter((c) => c !== p.courseCodeToDrop);
          }

          return {
            blockedCells,
            fullSlots,
            pinnedSlots,
            registeredSlots,
            selectedCourseCodes,
            selectedPlanIndex: 0,
          };
        }),

      setWeight: (key, value) =>
        set((s) => ({ weights: { ...s.weights, [key]: value }, selectedPlanIndex: 0 })),

      setWeights: (weights) => set({ weights, selectedPlanIndex: 0 }),

      setSelectedPlanIndex: (selectedPlanIndex) => set({ selectedPlanIndex }),

      stepPlan: (delta) => {
        const { timetables, selectedPlanIndex } = get();
        if (timetables.length === 0) return;
        const next = (selectedPlanIndex + delta + timetables.length) % timetables.length;
        set({ selectedPlanIndex: next });
      },

      savePlanBookmark: (key, timetable) =>
        set((s) => ({
          savedPlans: {
            ...s.savedPlans,
            [key]: {
              key,
              label: `Plan ${key}`,
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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

      addFriend: (friend) =>
        set((s) => ({
          friends: [...s.friends, friend],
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
        set((s) => ({
          solving: false,
          timetables,
          stats,
          explanation,
          selectedPlanIndex:
            s.selectedPlanIndex >= timetables.length ? 0 : s.selectedPlanIndex,
        })),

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
          const report = diffCatalogAgainstVerified(
            s.catalog,
            s.selectedCourseCodes,
            s.pinnedSlots,
            verifiedCourses,
            verifiedAt
          );
          const verifiedCodes = new Set(verifiedCourses.map((c) => c.code));
          const verifiedSlotIds = new Set(
            verifiedCourses.flatMap((c) => c.components.flatMap((g) => g.options.map((o) => o.id)))
          );

          let nextSelected = s.selectedCourseCodes.filter((c) => verifiedCodes.has(c));
          if (nextSelected.length === 0) {
            nextSelected = verifiedCourses.slice(0, 5).map((c) => c.code);
          }

          const nextPinned: Record<string, string> = {};
          for (const [compId, slotId] of Object.entries(s.pinnedSlots)) {
            if (verifiedSlotIds.has(slotId)) nextPinned[compId] = slotId;
          }

          const nextReg: Record<string, string> = {};
          for (const [compId, slotId] of Object.entries(s.registeredSlots)) {
            if (verifiedSlotIds.has(slotId)) nextReg[compId] = slotId;
          }

          return {
            catalog: verifiedCourses,
            selectedCourseCodes: nextSelected,
            pinnedSlots: nextPinned,
            registeredSlots: nextReg,
            fullSlots: s.fullSlots.filter((id) => verifiedSlotIds.has(id)),
            lastExtensionSyncAt: verifiedAt,
            trimesterLabel: trimesterLabel ?? `UTAR UnitReg Verified (${verifiedCourses.length} courses)`,
            verificationReport: report,
            selectedPlanIndex: 0,
          };
        }),

      dismissVerificationReport: () => set({ verificationReport: null }),
      setPendingQrCalendar: (pendingQrCalendar) => set({ pendingQrCalendar }),
    }),
    {
      name: 'clashfree-workspace-v1',
      partialize: (state) => ({
        trimesterLabel: state.trimesterLabel,
        semesterStartDate: state.semesterStartDate,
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
