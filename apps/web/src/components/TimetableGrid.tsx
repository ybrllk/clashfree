import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DAY_NAMES,
  SLOTS_PER_DAY,
  describeSlotId,
  formatMeetingTimeRange,
  formatSlotTime,
  gridSpan,
  layoutLanes,
  meetingTimeKey,
  slotOptionsClash,
  type DayIndex,
  type Meeting,
  type SlotOption,
} from '@clashfree/core';
import {
  Ban,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pin,
  PinOff,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { usePlannerStore, type PlanSlotKey } from '../store/usePlannerStore';
import { getCourseColor, getFriendColor } from '../styles/colors';
import { ClashExplainerBanner } from './ClashExplainerBanner';
import { VerificationBanner } from './VerificationBanner';

const ROW_HEIGHT_PX = 28; // Height per 30-min tick

interface GridEventBlock {
  slot: SlotOption;
  meeting: Meeting;
  equivGroups: SlotOption[];
  laneIdx: number;
  laneCount: number;
}

interface GhostBlock {
  option: SlotOption;
  meeting: Meeting;
  /** Courses that would have to move if this alternative is picked */
  clashesWith: string[];
  laneIdx: number;
  laneCount: number;
}

/** Pixel position of a class inside its day column */
function blockBox(meeting: Meeting, startTick: number): { top: number; height: number } {
  const { startSlot, endSlot } = gridSpan(meeting);
  return { top: (startSlot - startTick) * ROW_HEIGHT_PX + 2, height: (endSlot - startSlot) * ROW_HEIGHT_PX - 4 };
}

function allCellsOfDay(day: number): string[] {
  return Array.from({ length: SLOTS_PER_DAY }, (_, tick) => `${day}-${tick}`);
}

export function TimetableGrid({ onOpenImport }: { onOpenImport: () => void }) {
  const catalog = usePlannerStore((s) => s.catalog);
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const stepPlan = usePlannerStore((s) => s.stepPlan);
  const stats = usePlannerStore((s) => s.stats);
  const solving = usePlannerStore((s) => s.solving);
  const blockedCells = usePlannerStore((s) => s.blockedCells);
  const setBlockedCellsBatch = usePlannerStore((s) => s.setBlockedCellsBatch);
  const pinnedSlots = usePlannerStore((s) => s.pinnedSlots);
  const registeredSlots = usePlannerStore((s) => s.registeredSlots);
  const fullSlots = usePlannerStore((s) => s.fullSlots);
  const pinSlot = usePlannerStore((s) => s.pinSlot);
  const unpinSlot = usePlannerStore((s) => s.unpinSlot);
  const markSlotFull = usePlannerStore((s) => s.markSlotFull);
  const savePlanBookmark = usePlannerStore((s) => s.savePlanBookmark);
  const savedPlans = usePlannerStore((s) => s.savedPlans);
  const showGhostAlts = usePlannerStore((s) => s.showGhostAlts);
  const setShowGhostAlts = usePlannerStore((s) => s.setShowGhostAlts);
  const friends = usePlannerStore((s) => s.friends);
  const showFriendOverlay = usePlannerStore((s) => s.showFriendOverlay);
  const setShowFriendOverlay = usePlannerStore((s) => s.setShowFriendOverlay);
  const theme = usePlannerStore((s) => s.theme);
  const showToast = usePlannerStore((s) => s.showToast);

  const activeTimetable = timetables[selectedPlanIndex] ?? null;
  const blockedSet = useMemo(() => new Set(blockedCells), [blockedCells]);
  const fullSet = useMemo(() => new Set(fullSlots), [fullSlots]);

  // Inspected / hovered slot for Ghost Alternative-Slot overlays & Slot Action Bar
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [hoveredCompId, setHoveredCompId] = useState<string | null>(null);

  // Drag-to-paint blocked cells state
  const dragStateRef = useRef<{ active: boolean; mode: 'block' | 'unblock'; visited: Set<string> }>({
    active: false,
    mode: 'block',
    visited: new Set(),
  });
  const [dragPreviewKeys, setDragPreviewKeys] = useState<string[]>([]);
  const [dragMode, setDragMode] = useState<'block' | 'unblock'>('block');

  // Keyboard shortcuts (Left/Right arrow to browse Top-K plans, Esc to deselect slot)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return; // Alt+← is the browser's Back
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPlan(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPlan(-1);
      } else if (e.key === 'Escape') {
        setSelectedSlotId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepPlan]);

  // End drag-to-paint globally on pointerup
  useEffect(() => {
    const finishDrag = () => {
      if (!dragStateRef.current.active) return;
      const cells = Array.from(dragStateRef.current.visited);
      const mode = dragStateRef.current.mode;
      dragStateRef.current = { active: false, mode: 'block', visited: new Set() };
      setDragPreviewKeys([]);
      if (cells.length > 0) {
        setBlockedCellsBatch(cells, mode === 'block');
      }
    };
    const cancelDrag = () => {
      dragStateRef.current = { active: false, mode: 'block', visited: new Set() };
      setDragPreviewKeys([]);
    };
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', cancelDrag);
    return () => {
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', cancelDrag);
    };
  }, [setBlockedCellsBatch]);

  // Determine grid bounds (Mon–Fri default; expand to Sat/Sun or earlier/later hours if courses require)
  const { numDays, startTick, endTick } = useMemo(() => {
    let maxDay = 4;
    let minS = 2; // 08:00
    let maxS = 24; // 19:00
    const selectedCourses = catalog.filter((c) => selectedCourseCodes.includes(c.code));
    for (const c of selectedCourses) {
      for (const comp of c.components) {
        for (const opt of comp.options) {
          for (const m of opt.meetings) {
            if (m.day > maxDay) maxDay = m.day;
            if (m.startSlot < minS) minS = m.startSlot;
            if (m.endSlot > maxS) maxS = m.endSlot;
          }
        }
      }
    }
    return {
      numDays: maxDay + 1,
      startTick: Math.floor(minS / 2) * 2,
      endTick: Math.min(30, Math.ceil(maxS / 2) * 2),
    };
  }, [catalog, selectedCourseCodes]);

  const totalTicks = endTick - startTick;

  // Compute active slot for inspector bar
  const selectedSlot = useMemo(() => {
    if (!selectedSlotId || !activeTimetable) return null;
    return activeTimetable.slots.find((s) => s.id === selectedSlotId) ?? null;
  }, [selectedSlotId, activeTimetable]);

  const activeGhostCompId = selectedSlot?.componentId ?? hoveredCompId;

  // Compute Ghost Alternative-Slot overlays for hovered/selected component
  const ghostBlocksByDay = useMemo(() => {
    const raw: Array<Array<Omit<GhostBlock, 'laneIdx' | 'laneCount'>>> = Array.from({ length: 7 }, () => []);
    const byDay: GhostBlock[][] = Array.from({ length: 7 }, () => []);
    if (!showGhostAlts || !activeGhostCompId || !activeTimetable) return byDay;

    const currentOpt = activeTimetable.slots.find((s) => s.componentId === activeGhostCompId);
    const course = catalog.find((c) => c.code === activeGhostCompId.split(':')[0]);
    const comp = course?.components.find((g) => g.id === activeGhostCompId);
    if (!comp) return byDay;

    const seenTimeKeys = new Set<string>();
    if (currentOpt) {
      for (const m of currentOpt.meetings) {
        seenTimeKeys.add(meetingTimeKey(m));
      }
    }

    for (const opt of comp.options) {
      if (fullSet.has(opt.id)) continue;
      if (currentOpt && opt.id === currentOpt.id) continue;
      const clashesWith = activeTimetable.slots
        .filter((s) => s.componentId !== activeGhostCompId && slotOptionsClash(s, opt))
        .map((s) => `${s.courseCode} ${s.group}`);
      for (const m of opt.meetings) {
        const key = meetingTimeKey(m);
        if (seenTimeKeys.has(key)) continue;
        seenTimeKeys.add(key);
        raw[m.day]!.push({ option: opt, meeting: m, clashesWith });
      }
    }
    raw.forEach((list, d) => {
      byDay[d] = layoutLanes(list, (g) => gridSpan(g.meeting)).map(({ item, laneIdx, laneCount }) => ({ ...item, laneIdx, laneCount }));
    });
    return byDay;
  }, [showGhostAlts, activeGhostCompId, activeTimetable, catalog, fullSet]);

  // Lay out timetable event blocks per day (side-by-side split when odd/even weeks share a time range)
  const blocksByDay = useMemo(() => {
    const byDay: GridEventBlock[][] = Array.from({ length: 7 }, () => []);
    if (!activeTimetable) return byDay;

    const rawByDay: Array<Array<{ slot: SlotOption; meeting: Meeting; equivGroups: SlotOption[] }>> =
      Array.from({ length: 7 }, () => []);

    for (const slot of activeTimetable.slots) {
      const equivGroups = activeTimetable.equivalentGroups[slot.componentId] ?? [slot];
      for (const meeting of slot.meetings) {
        rawByDay[meeting.day]!.push({ slot, meeting, equivGroups });
      }
    }

    rawByDay.forEach((list, d) => {
      byDay[d] = layoutLanes(list, (b) => gridSpan(b.meeting)).map(({ item, laneIdx, laneCount }) => ({ ...item, laneIdx, laneCount }));
    });

    return byDay;
  }, [activeTimetable]);

  // Visible Friend Overlay blocks per day
  const friendBlocksByDay = useMemo(() => {
    const byDay: Array<Array<{ color: string; lane: number; meeting: Meeting }>> = Array.from({ length: 7 }, () => []);
    if (!showFriendOverlay) return byDay;
    let lane = 0;
    friends.forEach((friend, friendIdx) => {
      if (!friend.visible) return;
      const color = getFriendColor(friendIdx, theme);
      for (const fs of friend.slots) {
        for (const m of fs.meetings) byDay[m.day]!.push({ color, lane, meeting: m });
      }
      lane++;
    });
    return byDay;
  }, [friends, showFriendOverlay, theme]);

  // Touch: a swipe must scroll the page, so a finger blocks by tapping instead of dragging
  const lastPointerTypeRef = useRef('mouse');

  const toggleDay = (day: number) => {
    const cells = allCellsOfDay(day);
    const block = !cells.every((c) => blockedSet.has(c));
    setBlockedCellsBatch(cells, block);
    showToast(block ? `Blocked all of ${DAY_NAMES[day]}` : `Unblocked ${DAY_NAMES[day]}`);
  };

  const startDragCell = (cellKey: string) => {
    const mode = blockedSet.has(cellKey) ? 'unblock' : 'block';
    dragStateRef.current = { active: true, mode, visited: new Set([cellKey]) };
    setDragMode(mode);
    setDragPreviewKeys([cellKey]);
  };

  const enterDragCell = (cellKey: string) => {
    if (!dragStateRef.current.active) return;
    if (!dragStateRef.current.visited.has(cellKey)) {
      dragStateRef.current.visited.add(cellKey);
      setDragPreviewKeys(Array.from(dragStateRef.current.visited));
    }
  };

  const isCellVisuallyBlocked = (cellKey: string) => {
    if (dragPreviewKeys.includes(cellKey)) {
      return dragMode === 'block';
    }
    return blockedSet.has(cellKey);
  };

  const visibleFriendsCount = friends.filter((f) => f.visible).length;

  return (
    <section className="glass-island rounded-[28px] p-4 space-y-3.5 min-w-0">
      {/* Top Plan Navigator & Quick Metrics Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-pill p-1 rounded-full inline-flex items-center gap-1">
            <button
              id="btn-prev-plan"
              type="button"
              onClick={() => stepPlan(-1)}
              disabled={timetables.length <= 1}
              aria-label="Previous timetable"
              className="tap w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40 hover:bg-[var(--pill-hover)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span id="plan-counter-label" className="px-2 text-xs font-bold tabular-nums">
              {solving && timetables.length === 0
                ? 'Solving…'
                : timetables.length > 0
                  ? `Plan #${selectedPlanIndex + 1} of ${timetables.length}`
                  : '0 Plans'}
            </span>
            <button
              id="btn-next-plan"
              type="button"
              onClick={() => stepPlan(1)}
              disabled={timetables.length <= 1}
              aria-label="Next timetable"
              className="tap w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40 hover:bg-[var(--pill-hover)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {activeTimetable && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className="px-2.5 py-1 rounded-full font-semibold tabular-nums"
                style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
              >
                {activeTimetable.score.total} pts · {activeTimetable.score.physicalDayCount} Campus Days
              </span>
              {activeTimetable.score.freeDays.length > 0 && (
                <span
                  className="px-2.5 py-1 rounded-full font-medium"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
                >
                  Free: {activeTimetable.score.freeDays.map((d) => DAY_NAMES[d]).join(', ')}
                </span>
              )}
              {activeTimetable.comboCount > 1 && (
                <span
                  className="px-2.5 py-1 rounded-full font-medium"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
                  title="Equivalent slot groups sharing identical times are grouped here as backup bidding options"
                >
                  {activeTimetable.comboCount} backup combos
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right Controls: Save Plan A/B/C + Ghost Toggle + Friend Toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          {activeTimetable && (
            <div className="glass-pill p-0.5 rounded-full inline-flex items-center gap-0.5">
              {(['A', 'B', 'C'] as PlanSlotKey[]).map((key) => {
                const isSavedHere = savedPlans[key]?.timetable.shapeKey === activeTimetable.shapeKey;
                return (
                  <button
                    key={key}
                    id={`btn-save-plan-${key}`}
                    type="button"
                    onClick={() => {
                      savePlanBookmark(key, activeTimetable);
                      showToast(savedPlans[key] ? `Replaced Plan ${key}` : `Saved as Plan ${key}`);
                    }}
                    className="tap justify-center px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    style={
                      isSavedHere
                        ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                        : { color: 'var(--text-secondary)' }
                    }
                    title={`Bookmark current timetable as Plan ${key}`}
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>{key}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            id="btn-toggle-ghost-alts"
            type="button"
            onClick={() => setShowGhostAlts(!showGhostAlts)}
            aria-pressed={showGhostAlts}
            title="Show other time slots for the class you pick"
            className="tap glass-pill px-2.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            style={showGhostAlts ? { color: 'var(--accent)' } : { color: 'var(--text-muted)' }}
          >
            {showGhostAlts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Alternatives</span>
          </button>

          {friends.length > 0 && (
            <button
              id="btn-toggle-friend-overlay"
              type="button"
              onClick={() => setShowFriendOverlay(!showFriendOverlay)}
              className="tap glass-pill px-2.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={showFriendOverlay ? { color: 'var(--accent)' } : { color: 'var(--text-muted)' }}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Friends ({visibleFriendsCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Live UnitReg Verification Diff Banner */}
      <VerificationBanner />

      {/* Clash Explainer Banner (only when 0 timetables match) */}
      <ClashExplainerBanner />

      {/* Helper Hint Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
        <span className="hidden sm:inline">
          Drag empty cells to block hours · Click a day name to block the whole day · Click a class to pin, swap or mark it full
        </span>
        <span className="sm:hidden">Tap a class for options · Tap empty cells or a day name to block time</span>
        {stats && stats.rawCombinations > 0 && (
          <span
            className="tabular-nums"
            title={`${stats.rawCombinations.toLocaleString()} slot combinations, grouped by identical class times`}
          >
            {stats.truncated
              ? `Best picks from over ${stats.uniqueShapes.toLocaleString()} timetables`
              : `${stats.uniqueShapes.toLocaleString()} possible ${stats.uniqueShapes === 1 ? 'timetable' : 'timetables'}`}
            <span className="hidden sm:inline"> · ← / → to browse</span>
          </span>
        )}
      </div>

      {/* Selected Slot Inspector Action Bar */}
      {selectedSlot && activeTimetable && (
        <div
          id="slot-inspector-bar"
          className="rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            background: 'var(--glass-bg-strong)',
            border: '1px solid var(--glass-border)',
            boxShadow: 'var(--glass-shadow-sm)',
          }}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="font-bold flex items-center gap-2 flex-wrap">
              <span>
                {describeSlotId(selectedSlot.id)}
              </span>
              <span
                className="px-2 py-0.5 rounded-full font-mono text-[11px]"
                style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
              >
                Slot #{selectedSlot.slotNumber} · {selectedSlot.mode.toUpperCase()}
              </span>
            </div>
            <div style={{ color: 'var(--text-secondary)' }}>
              {selectedSlot.meetings
                .map((m) => `${DAY_NAMES[m.day]} ${formatMeetingTimeRange(m)} (${m.weeksLabel}, ${m.room})`)
                .join(' + ')}
              {(activeTimetable.equivalentGroups[selectedSlot.componentId]?.length ?? 0) > 1 && (
                <span className="ml-2 font-semibold" style={{ color: 'var(--accent)' }}>
                  · Equivalent backups:{' '}
                  {activeTimetable.equivalentGroups[selectedSlot.componentId]!
                    .map((g) => `${g.group} (#${g.slotNumber})`)
                    .join(', ')}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {pinnedSlots[selectedSlot.componentId] === selectedSlot.id ? (
              <button
                id="btn-inspector-unpin"
                type="button"
                onClick={() => {
                  unpinSlot(selectedSlot.componentId);
                  showToast(`Unpinned ${selectedSlot.courseCode} ${selectedSlot.group}`);
                }}
                className="tap glass-pill px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <PinOff className="w-3.5 h-3.5" />
                <span>{registeredSlots[selectedSlot.componentId] ? 'Undo registered' : 'Unpin'}</span>
              </button>
            ) : (
              <button
                id="btn-inspector-pin"
                type="button"
                onClick={() => {
                  pinSlot(selectedSlot.componentId, selectedSlot.id);
                  showToast(`Pinned ${selectedSlot.courseCode} ${selectedSlot.group}`);
                }}
                className="tap px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
              >
                <Pin className="w-3.5 h-3.5" />
                <span>Pin Slot</span>
              </button>
            )}

            <button
              id="btn-inspector-mark-full"
              type="button"
              onClick={() => {
                markSlotFull(selectedSlot.id, selectedSlot.componentId);
                setSelectedSlotId(null);
                showToast(`Marked ${selectedSlot.courseCode} ${selectedSlot.group} full — re-solved!`);
              }}
              className="tap px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--danger-fill)', color: 'var(--accent-fg)' }}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Mark Full</span>
            </button>

            <button
              type="button"
              aria-label="Close slot inspector"
              onClick={() => setSelectedSlotId(null)}
              className="tap w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-[var(--pill-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Friend color legend */}
      {showFriendOverlay && visibleFriendsCount > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
          {friends.map((f, i) =>
            f.visible ? (
              <span key={f.id} className="inline-flex items-center gap-1.5">
                <span className="w-2 h-3.5 rounded-full" style={{ background: getFriendColor(i, theme) }} />
                {f.name}
              </span>
            ) : null
          )}
        </div>
      )}

      {/* Empty state */}
      {selectedCourseCodes.length === 0 && (
        <div id="grid-empty-state" className="rounded-3xl p-6 text-center space-y-3" style={{ background: 'var(--glass-bg-strong)' }}>
          <div className="text-sm font-bold">Pick your courses to see timetables</div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Tick the courses you&apos;re taking in the Courses list. Every timetable shown is free of clashes.
          </p>
          <button
            type="button"
            onClick={onOpenImport}
            className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            My courses aren&apos;t listed
          </button>
        </div>
      )}

      {/* Main Weekly Grid */}
      <div className="overflow-x-auto">
        <div
          className="min-w-[620px] rounded-2xl overflow-hidden border select-none"
          style={{
            background: 'var(--glass-bg-subtle)',
            borderColor: 'var(--glass-hairline)',
          }}
        >
          {/* Day Headers */}
          <div
            className="grid border-b text-xs font-bold"
            style={{
              gridTemplateColumns: `60px repeat(${numDays}, minmax(0, 1fr))`,
              borderColor: 'var(--glass-hairline)',
              background: 'var(--glass-bg)',
            }}
          >
            <div className="py-2.5 text-center font-mono" style={{ color: 'var(--text-muted)' }}>
              Time
            </div>
            {Array.from({ length: numDays }, (_, d) => {
              const isFreeDay = activeTimetable?.score.freeDays.includes(d as DayIndex);
              const isDayBlocked = allCellsOfDay(d).every((c) => blockedSet.has(c));
              return (
                <button
                  key={d}
                  id={`day-header-${d}`}
                  type="button"
                  aria-pressed={isDayBlocked}
                  title={isDayBlocked ? `Unblock ${DAY_NAMES[d]}` : `Block all of ${DAY_NAMES[d]}`}
                  onClick={() => toggleDay(d)}
                  className="tap py-2.5 text-center border-l flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--pill-hover)]"
                  style={{ borderColor: 'var(--glass-hairline)', color: isDayBlocked ? 'var(--danger)' : undefined }}
                >
                  <span>{DAY_NAMES[d]}</span>
                  {isFreeDay && (
                    <span
                      className="px-1.5 py-0.2 rounded-full text-[11px] font-semibold"
                      style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                    >
                      Free
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Grid Body */}
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: `60px repeat(${numDays}, minmax(0, 1fr))`,
              height: `${totalTicks * ROW_HEIGHT_PX}px`,
            }}
          >
            {/* Left Time Axis */}
            <div className="relative" style={{ background: 'var(--glass-bg-subtle)' }}>
              {Array.from({ length: totalTicks }, (_, i) => {
                const tick = startTick + i;
                const isHour = tick % 2 === 0;
                return (
                  <div
                    key={tick}
                    className="flex items-start justify-end pr-2 text-[11px] font-mono tabular-nums"
                    style={{
                      height: `${ROW_HEIGHT_PX}px`,
                      color: 'var(--text-muted)',
                      borderTop: isHour && i > 0 ? '1px solid var(--glass-hairline)' : undefined,
                    }}
                  >
                    {isHour ? <span className="mt-0.5">{formatSlotTime(tick)}</span> : null}
                  </div>
                );
              })}
            </div>

            {/* Day Columns */}
            {Array.from({ length: numDays }, (_, day) => (
              <div
                key={day}
                className="relative border-l"
                style={{ borderColor: 'var(--glass-hairline)' }}
              >
                {/* Interactive 30-min Background Cells (Drag-to-Block) */}
                {Array.from({ length: totalTicks }, (_, i) => {
                  const tick = startTick + i;
                  const cellKey = `${day}-${tick}`;
                  const isBlocked = isCellVisuallyBlocked(cellKey);
                  const isHour = tick % 2 === 0;
                  const isLunch = tick >= 10 && tick < 14;

                  return (
                    <div
                      key={cellKey}
                      data-cell-key={cellKey}
                      onPointerDown={(e) => {
                        lastPointerTypeRef.current = e.pointerType;
                        if (e.pointerType === 'touch' || e.button !== 0) return;
                        e.preventDefault();
                        startDragCell(cellKey);
                      }}
                      onClick={() => {
                        if (lastPointerTypeRef.current === 'touch') {
                          setBlockedCellsBatch([cellKey], !blockedSet.has(cellKey));
                        }
                      }}
                      onPointerEnter={() => enterDragCell(cellKey)}
                      className="w-full cursor-crosshair transition-colors"
                      style={{
                        height: `${ROW_HEIGHT_PX}px`,
                        borderTop:
                          i > 0
                            ? isHour
                              ? '1px solid var(--glass-hairline)'
                              : '1px dashed color-mix(in srgb, var(--glass-hairline) 55%, transparent)'
                            : undefined,
                        background: isBlocked
                          ? 'var(--danger-bg)'
                          : isLunch
                            ? 'color-mix(in srgb, var(--success-bg) 25%, transparent)'
                            : 'transparent',
                      }}
                      title={`Drag to block ${DAY_NAMES[day]} ${formatSlotTime(tick)}`}
                    >
                      {isBlocked && isHour && (
                        <span
                          className="text-[10px] font-semibold px-1.5 select-none pointer-events-none"
                          style={{ color: 'var(--danger)' }}
                        >
                          Blocked
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* Friend Overlay Layer */}
                {friendBlocksByDay[day]!.map((fb, idx) => {
                  const { top, height } = blockBox(fb.meeting, startTick);
                  return (
                    <div
                      key={`friend-${day}-${idx}`}
                      className="absolute w-1.5 rounded-full pointer-events-none z-10"
                      style={{
                        top: `${top}px`,
                        height: `${Math.max(16, height)}px`,
                        right: `${2 + fb.lane * 7}px`,
                        background: fb.color,
                        opacity: 0.8,
                      }}
                    />
                  );
                })}

                {/* Ghost Alternative-Slot Overlays */}
                {ghostBlocksByDay[day]!.map((ghost, idx) => {
                  const { top, height } = blockBox(ghost.meeting, startTick);
                  const color = getCourseColor(ghost.option.courseCode, selectedCourseCodes, theme);
                  return (
                    <button
                      key={`ghost-${ghost.option.id}-${idx}`}
                      type="button"
                      title={
                        ghost.clashesWith.length > 0
                          ? `Overlaps ${ghost.clashesWith.join(', ')}, which would have to move`
                          : 'Fits with your other classes'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        pinSlot(ghost.option.componentId, ghost.option.id);
                        setSelectedSlotId(ghost.option.id);
                        showToast(`Swapped to ${ghost.option.courseCode} ${ghost.option.group}`);
                      }}
                      className="absolute rounded-2xl px-2 py-1 text-left overflow-hidden cursor-pointer z-20 transition-transform hover:scale-[1.01]"
                      style={{
                        top: `${top}px`,
                        height: `${Math.max(24, height)}px`,
                        left: `calc(${(ghost.laneIdx * 100) / ghost.laneCount}% + 3px)`,
                        width: `calc(${100 / ghost.laneCount}% - 6px)`,
                        // Opaque backing so the class underneath doesn't show through the label
                        background: `linear-gradient(${color.glass}, ${color.glass}), var(--glass-bg-strong)`,
                        border: `2px dashed ${ghost.clashesWith.length > 0 ? 'var(--warning)' : color.solid}`,
                        color: color.text,
                        // While only hovering, a clickable preview would steal the pointer and flicker
                        pointerEvents: selectedSlot ? 'auto' : 'none',
                      }}
                    >
                      <div className="text-[11px] font-bold truncate leading-tight flex items-center gap-1">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ghost.option.group}</span>
                      </div>
                      {height >= 42 && (
                        <div className="text-[10px] truncate opacity-80">
                          {ghost.clashesWith.length > 0 ? `Moves ${ghost.clashesWith.join(', ')}` : `Swap · ${ghost.meeting.weeksLabel}`}
                        </div>
                      )}
                    </button>
                  );
                })}

                {/* Placed Class Capsules */}
                {blocksByDay[day]!.map((block) => {
                  const { top, height } = blockBox(block.meeting, startTick);
                  const widthPct = 100 / block.laneCount;
                  const leftPct = block.laneIdx * widthPct;

                  const color = getCourseColor(block.slot.courseCode, selectedCourseCodes, theme);
                  const isPinned = pinnedSlots[block.slot.componentId] === block.slot.id;
                  const isSelected = selectedSlotId === block.slot.id;
                  const groupNames = block.equivGroups.map((g) => g.group).join('/');
                  const isOnline = block.slot.mode === 'online';
                  const isOffGrid = block.meeting.startMin !== undefined; // the hour lines don't show its time

                  // Check if any visible friend shares this exact slot
                  const sharedFriendNames = showFriendOverlay
                    ? friends
                        .filter(
                          (f) =>
                            f.visible &&
                            f.slots.some(
                              (fs) =>
                                fs.courseCode === block.slot.courseCode &&
                                fs.type === block.slot.type &&
                                (fs.group === block.slot.group ||
                                  fs.meetings.some(
                                    (fm) =>
                                      fm.day === block.meeting.day &&
                                      fm.startSlot === block.meeting.startSlot &&
                                      fm.endSlot === block.meeting.endSlot
                                  ))
                            )
                        )
                        .map((f) => f.name)
                    : [];

                  return (
                    <button
                      key={`${block.slot.id}-${block.meeting.day}-${block.meeting.startSlot}`}
                      type="button"
                      onMouseEnter={() => setHoveredCompId(block.slot.componentId)}
                      onMouseLeave={() => setHoveredCompId(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSlotId((prev) => (prev === block.slot.id ? null : block.slot.id));
                      }}
                      className={`absolute rounded-2xl ${block.laneCount > 1 ? 'px-1.5' : 'px-2'} py-1 text-left overflow-hidden cursor-pointer z-10 transition-all hover:brightness-105`}
                      style={{
                        top: `${top}px`,
                        height: `${Math.max(24, height)}px`,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                        // Backing layer keeps the grid lines from running through the text
                        background: `linear-gradient(${color.glass}, ${color.glass}), var(--glass-bg-strong)`,
                        border: isSelected
                          ? `2px solid ${color.solid}`
                          : `1px ${isOnline ? 'dashed' : 'solid'} ${color.border}`,
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
                        color: color.text,
                      }}
                    >
                      <div className={`flex items-center justify-between gap-1 ${block.laneCount > 1 ? 'text-[11px]' : 'text-xs'} font-bold leading-tight`}>
                        <span className="truncate">
                          {block.laneCount > 1
                            ? `${block.slot.courseCode.slice(-4)} ${block.slot.group}`
                            : `${block.slot.courseCode} ${groupNames}`}
                        </span>
                        {isPinned && (
                          <span title={registeredSlots[block.slot.componentId] ? 'Registered' : 'Pinned'}>
                            {registeredSlots[block.slot.componentId] ? '🔒' : '📌'}
                          </span>
                        )}
                      </div>

                      {height >= 44 && (
                        <div className="text-[11px] truncate opacity-85 leading-tight mt-0.5">
                          {block.laneCount > 1
                            ? block.meeting.weeksLabel
                            : `${isOffGrid ? `${formatMeetingTimeRange(block.meeting)} · ` : ''}${isOnline ? 'Online' : block.meeting.room} · ${block.meeting.weeksLabel}`}
                        </div>
                      )}

                      {height >= 72 && block.laneCount === 1 && (
                        <div className="text-[11px] truncate opacity-70 leading-tight mt-0.5">
                          {block.slot.courseName}
                        </div>
                      )}

                      {sharedFriendNames.length > 0 && height >= 48 && (
                        <div
                          className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold whitespace-nowrap max-w-full overflow-hidden"
                          style={{ background: 'var(--glass-bg-strong)', color: color.text }}
                        >
                          <Users className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">w/ {sharedFriendNames.join(', ')}</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
