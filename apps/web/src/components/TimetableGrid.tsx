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

const DAY_ROW_HEIGHT_PX = 92;
const LANE_MIN_HEIGHT_PX = 54;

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

/** Horizontal left/width percentage of a class inside its day timeline */
function horizontalSpan(meeting: Meeting, startTick: number, totalTicks: number): { leftPct: number; widthPct: number } {
  const { startSlot, endSlot } = gridSpan(meeting);
  return {
    leftPct: ((startSlot - startTick) / totalTicks) * 100,
    widthPct: ((endSlot - startSlot) / totalTicks) * 100,
  };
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
                {activeTimetable.score.physicalDayCount} Campus Days
              </span>
              {activeTimetable.score.freeDays.length > 0 && (
                <span
                  className="px-2.5 py-1 rounded-full font-medium"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
                >
                  Free: {activeTimetable.score.freeDays.map((d) => DAY_NAMES[d]).join(', ')}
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
          <div className="text-sm font-bold">Select courses to generate timetables</div>
          <button
            type="button"
            onClick={onOpenImport}
            className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            Import Courses
          </button>
        </div>
      )}

      {/* Main Horizontal Weekly Grid (Days as Rows, Time Left-to-Right) */}
      <div className="overflow-x-auto">
        <div
          className="min-w-[780px] rounded-2xl overflow-hidden border select-none"
          style={{
            background: 'var(--glass-bg-subtle)',
            borderColor: 'var(--glass-hairline)',
          }}
        >
          {/* Top Time Axis */}
          <div
            className="grid border-b text-[11px] font-mono"
            style={{
              gridTemplateColumns: `68px repeat(${totalTicks}, minmax(0, 1fr))`,
              borderColor: 'var(--glass-hairline)',
              background: 'var(--glass-bg)',
              color: 'var(--text-muted)',
            }}
          >
            <div className="py-2.5 text-center font-sans text-xs font-bold">
              Day
            </div>
            {Array.from({ length: totalTicks / 2 }, (_, hIdx) => {
              const tick = startTick + hIdx * 2;
              return (
                <div
                  key={tick}
                  className="py-2.5 pl-1.5 border-l tabular-nums truncate"
                  style={{
                    gridColumn: 'span 2',
                    borderColor: 'var(--glass-hairline)',
                  }}
                >
                  {formatSlotTime(tick)}
                </div>
              );
            })}
          </div>

          {/* Horizontal Day Rows */}
          <div className="divide-y" style={{ borderColor: 'var(--glass-hairline)' }}>
            {Array.from({ length: numDays }, (_, day) => {
              const isFreeDay = activeTimetable?.score.freeDays.includes(day as DayIndex);
              const isDayBlocked = allCellsOfDay(day).every((c) => blockedSet.has(c));
              const dayBlocks = blocksByDay[day]!;
              const maxLanes = dayBlocks.reduce((m, b) => Math.max(m, b.laneCount), 1);
              const rowHeight = Math.max(DAY_ROW_HEIGHT_PX, maxLanes * LANE_MIN_HEIGHT_PX);

              return (
                <div
                  key={day}
                  className="grid"
                  style={{
                    gridTemplateColumns: `68px minmax(0, 1fr)`,
                    height: `${rowHeight}px`,
                    borderColor: 'var(--glass-hairline)',
                  }}
                >
                  {/* Left Day Button (click to block/unblock whole day) */}
                  <button
                    id={`day-header-${day}`}
                    type="button"
                    aria-pressed={isDayBlocked}
                    title={isDayBlocked ? `Unblock ${DAY_NAMES[day]}` : `Block all of ${DAY_NAMES[day]}`}
                    onClick={() => toggleDay(day)}
                    className="tap border-r flex flex-col items-center justify-center gap-1 px-1 cursor-pointer hover:bg-[var(--pill-hover)]"
                    style={{
                      borderColor: 'var(--glass-hairline)',
                      background: 'var(--glass-bg-subtle)',
                      color: isDayBlocked ? 'var(--danger)' : undefined,
                    }}
                  >
                    <span className="text-xs font-bold">{DAY_NAMES[day]}</span>
                    {isFreeDay && (
                      <span
                        className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                        style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                      >
                        Free
                      </span>
                    )}
                  </button>

                  {/* Horizontal Timeline Area */}
                  <div className="relative h-full">
                    {/* Interactive 30-min Background Cells (Drag-to-Block on desktop, Tap on touch) */}
                    <div
                      className="grid h-full"
                      style={{ gridTemplateColumns: `repeat(${totalTicks}, minmax(0, 1fr))` }}
                    >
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
                            className="h-full cursor-crosshair transition-colors overflow-hidden"
                            style={{
                              borderLeft:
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
                                className="block text-[10px] font-semibold px-1 pt-1 select-none pointer-events-none truncate"
                                style={{ color: 'var(--danger)' }}
                              >
                                Blocked
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Friend Overlay Layer */}
                    {friendBlocksByDay[day]!.map((fb, idx) => {
                      const { leftPct, widthPct } = horizontalSpan(fb.meeting, startTick, totalTicks);
                      return (
                        <div
                          key={`friend-${day}-${idx}`}
                          className="absolute h-1.5 rounded-full pointer-events-none z-10"
                          style={{
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            bottom: `${2 + fb.lane * 7}px`,
                            background: fb.color,
                            opacity: 0.8,
                          }}
                        />
                      );
                    })}

                    {/* Ghost Alternative-Slot Overlays */}
                    {ghostBlocksByDay[day]!.map((ghost, idx) => {
                      const { leftPct, widthPct } = horizontalSpan(ghost.meeting, startTick, totalTicks);
                      const heightPct = 100 / ghost.laneCount;
                      const topPct = ghost.laneIdx * heightPct;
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
                          className="absolute rounded-2xl px-2 py-1 text-left overflow-hidden cursor-pointer z-20 transition-transform hover:scale-[1.01] flex flex-col justify-center"
                          style={{
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            top: `calc(${topPct}% + 3px)`,
                            height: `calc(${heightPct}% - 6px)`,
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
                          <div className="text-[10px] truncate opacity-80">
                            {ghost.clashesWith.length > 0 ? `Moves ${ghost.clashesWith.join(', ')}` : `Swap · ${ghost.meeting.weeksLabel}`}
                          </div>
                        </button>
                      );
                    })}

                    {/* Placed Class Capsules */}
                    {dayBlocks.map((block) => {
                      const { leftPct, widthPct } = horizontalSpan(block.meeting, startTick, totalTicks);
                      const heightPct = 100 / block.laneCount;
                      const topPct = block.laneIdx * heightPct;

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
                          className={`absolute rounded-2xl ${block.laneCount > 1 ? 'px-2 py-0.5' : 'px-2.5 py-1.5'} text-left overflow-hidden cursor-pointer z-10 transition-all hover:brightness-105 flex flex-col justify-center`}
                          style={{
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            top: `calc(${topPct}% + 3px)`,
                            height: `calc(${heightPct}% - 6px)`,
                            // Backing layer keeps the grid lines from running through the text
                            background: `linear-gradient(${color.glass}, ${color.glass}), var(--glass-bg-strong)`,
                            border: isSelected
                              ? `2px solid ${color.solid}`
                              : `1px ${isOnline ? 'dashed' : 'solid'} ${color.border}`,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
                            color: color.text,
                          }}
                        >
                          <div
                            className={`flex items-center justify-between gap-1 ${block.laneCount > 1 ? 'text-[11px]' : 'text-xs'} font-bold leading-tight`}
                          >
                            <span className="truncate">
                              {block.laneCount > 1
                                ? `${block.slot.courseCode} ${block.slot.group}`
                                : `${block.slot.courseCode} ${groupNames}`}
                            </span>
                            {isPinned && (
                              <span title={registeredSlots[block.slot.componentId] ? 'Registered' : 'Pinned'}>
                                {registeredSlots[block.slot.componentId] ? '🔒' : '📌'}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] truncate opacity-85 leading-tight mt-0.5">
                            {`${isOffGrid ? `${formatMeetingTimeRange(block.meeting)} · ` : ''}${isOnline ? 'Online' : block.meeting.room} · ${block.meeting.weeksLabel}`}
                          </div>

                          {block.laneCount === 1 && (
                            <div className="text-[11px] truncate opacity-70 leading-tight mt-0.5">
                              {block.slot.courseName}
                            </div>
                          )}

                          {sharedFriendNames.length > 0 && block.laneCount === 1 && (
                            <div
                              className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold whitespace-nowrap max-w-full overflow-hidden self-start"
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
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
