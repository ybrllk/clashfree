export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Mon .. 6 = Sun
export type ClassMode = 'physical' | 'online' | 'hybrid';
export type ComponentType = 'L' | 'T' | 'P' | 'OTHER';
export type CourseSource = 'utar-unitreg' | 'utar-fgo' | 'manual' | 'demo';

export interface Meeting {
  day: DayIndex;
  /** 0 = 07:00, each tick = 30 minutes (0..30 => 07:00..22:00) */
  startSlot: number;
  /** Exclusive end slot */
  endSlot: number;
  /** 16-bit bitmask: bit (w - 1) indicates week w (W1..W16) */
  weekMask: number;
  weeksLabel: string;
  room: string;
  /**
   * Exact start and end in minutes from midnight. Only set when the class does not sit on the
   * 30-minute grid (10:15) or runs outside it (until 23:00); the slots are then rounded outwards.
   */
  startMin?: number;
  endMin?: number;
}

export interface SlotOption {
  id: string;
  courseCode: string;
  courseName: string;
  componentId: string; // "${courseCode}:${type}"
  type: ComponentType;
  group: string;
  slotNumber: string;
  classSize?: string;
  mode: ClassMode;
  remark?: string;
  meetings: Meeting[];
}

export interface ComponentGroup {
  id: string; // "${courseCode}:${type}"
  courseCode: string;
  courseName: string;
  type: ComponentType;
  options: SlotOption[];
}

export interface Course {
  code: string;
  name: string;
  creditHours: number;
  components: ComponentGroup[];
  source: CourseSource;
}

export interface SolverWeights {
  campusDays: number;
  avoidEarly: number;
  protectLunch: number;
  minimizeGaps: number;
  friendSync: number;
}

export interface FriendSlotSummary {
  courseCode: string;
  courseName: string;
  type: ComponentType;
  group: string;
  slotNumber: string;
  mode: ClassMode;
  meetings: Meeting[];
}

export interface FriendTimetable {
  id: string;
  name: string;
  visible: boolean;
  slots: FriendSlotSummary[];
}

export interface SolverConstraints {
  /** Blocked cells in "${day}-${slot}" format (30-min ticks) */
  blockedCells: string[];
  /** ComponentId -> SlotOption.id for locked/registered slots */
  pinnedSlots: Record<string, string>;
  /** SlotOption.id list for banned or full slots */
  fullSlots: string[];
  /** Optional days (0..6) where only online classes are allowed */
  onlineOnlyDays?: DayIndex[];
  /** Early morning cutoff slot (default 6 => 10:00) */
  earlyCutoffSlot?: number;
  /** Max unique shapes returned (default 200) */
  topK?: number;
  /** Hard node budget to keep solve interactive (default 250000) */
  maxNodes?: number;
  /** Skip the guided pass when plans were already found (used by quick "would this help?" probes) */
  probeOnly?: boolean;
  /** ComponentIds already registered on UnitReg: never suggested as something to give up */
  registeredComponents?: string[];
}

export interface ScoreBreakdown {
  total: number;
  campusDays: number;
  avoidEarly: number;
  protectLunch: number;
  minimizeGaps: number;
  friendSync: number;
  physicalDayCount: number;
  activeDayCount: number;
  freeDays: DayIndex[];
  totalGapMinutes: number;
  earlyMinutes: number;
  lunchFreeDays: number;
  sharedFriendSlots: number;
  sharedFriendLunches: number;
}

export interface GroupedTimetable {
  shapeKey: string;
  slots: SlotOption[];
  /** ComponentId -> equivalent backup SlotOptions sharing identical meeting times & mode */
  equivalentGroups: Record<string, SlotOption[]>;
  comboCount: number;
  score: ScoreBreakdown;
}

export interface MrvStepInfo {
  componentId: string;
  courseCode: string;
  type: ComponentType;
  validOptionCount: number;
  totalOptionCount: number;
}

export interface SolveStats {
  rawCombinations: number;
  uniqueShapes: number;
  nodesVisited: number;
  cartesianEstimate: number;
  solveMs: number;
  /** The search space was too large to enumerate: counts are lower bounds and plans come from a guided search */
  truncated: boolean;
  mrvOrder: MrvStepInfo[];
}

export interface SolveResult {
  timetables: GroupedTimetable[];
  stats: SolveStats;
}

export type RelaxationKind =
  | 'unblock-day'
  | 'unblock-window'
  | 'restore-full'
  | 'unpin-slot'
  | 'unpin-all'
  | 'allow-day'
  | 'drop-course';

export interface RelaxationSuggestion {
  id: string;
  kind: RelaxationKind;
  label: string;
  detail: string;
  recoveredShapes: number;
  /** More plans exist than were counted */
  recoveredIsLowerBound?: boolean;
  /** Action payload consumed by UI to apply the 1-click fix */
  payload: {
    blockedCellsToRemove?: string[];
    fullSlotToRestore?: string;
    pinnedComponentToUnpin?: string;
    pinnedComponentsToUnpin?: string[];
    onlineOnlyDayToAllow?: DayIndex;
    courseCodeToDrop?: string;
  };
}

export interface ClashExplanation {
  zeroDomainComponents: Array<{
    componentId: string;
    courseCode: string;
    type: ComponentType;
    reason: string;
  }>;
  /** Plain sentences naming the classes that overlap, when no filter is to blame */
  conflicts: string[];
  suggestions: RelaxationSuggestion[];
}

export interface ParseResult {
  courses: Course[];
  warnings: string[];
  rawRowCount: number;
}

export interface ManualSlotDraft {
  type: ComponentType;
  group: string;
  slotNumber: string;
  mode: ClassMode;
  day: DayIndex;
  startTime: string; // "10:00"
  endTime: string;   // "12:00"
  weeks: string;     // "1-14" or "1,3,5,7,9,11,13"
  room: string;
}

export interface ManualCourseDraft {
  code: string;
  name: string;
  creditHours: number;
  slots: ManualSlotDraft[];
}

/** Contract ready for Milestone 2 Chrome/Edge MV3 Extension bridge */
export interface ExtensionSyncPayload {
  type: 'CLASHFREE_EXTENSION_SYNC';
  version: 1;
  source: 'utar-unitreg' | 'utar-fgo';
  trimesterLabel?: string;
  htmlPages?: string[];
  courses?: Course[];
  verifiedAt: string;
}
