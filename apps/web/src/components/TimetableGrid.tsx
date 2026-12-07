import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DAY_NAMES,
  formatMeetingTimeRange,
  formatSlotTime,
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
import { getCourseColor } from '../styles/colors';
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
}

export function TimetableGrid() {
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
  const allCodes = useMemo(() => catalog.map((c) => c.code), [catalog]);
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
    window.addEventListener('pointerup', finishDrag);
    return () => window.removeEventListener('pointerup', finishDrag);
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
    const byDay: GhostBlock[][] = Array.from({ length: 7 }, () => []);
    if (!showGhostAlts || !activeGhostCompId || !activeTimetable) return byDay;

    const currentOpt = activeTimetable.slots.find((s) => s.componentId === activeGhostCompId);
    const course = catalog.find((c) => c.code === activeGhostCompId.split(':')[0]);
    const comp = course?.components.find((g) => g.id === activeGhostCompId);
    if (!comp) return byDay;

    const seenTimeKeys = new Set<string>();
    if (currentOpt) {
      for (const m of currentOpt.meetings) {
        seenTimeKeys.add(`${m.day}:${m.startSlot}-${m.endSlot}:${m.weekMask}`);
      }
    }

    for (const opt of comp.options) {
      if (fullSet.has(opt.id)) continue;
      if (currentOpt && opt.id === currentOpt.id) continue;
      for (const m of opt.meetings) {
        const key = `${m.day}:${m.startSlot}-${m.endSlot}:${m.weekMask}`;
        if (seenTimeKeys.has(key)) continue;
        seenTimeKeys.add(key);
        byDay[m.day]!.push({ option: opt, meeting: m });
      }
    }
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

    for (let d = 0; d < 7; d++) {
      const list = rawByDay[d]!;
      list.forEach((item) => {
        const overlapping = list.filter(
          (other) =>
            other.meeting.startSlot < item.meeting.endSlot &&
            other.meeting.endSlot > item.meeting.startSlot
        );
        byDay[d]!.push({
          ...item,
          laneCount: overlapping.length,
          laneIdx: overlapping.indexOf(item),
        });
      });
    }

    return byDay;
  }, [activeTimetable]);

  // Visible Friend Overlay blocks per day
  const friendBlocksByDay = useMemo(() => {
    const byDay: Array<
      Array<{ friendName: string; courseCode: string; group: string; meeting: Meeting }>
    > = Array.from({ length: 7 }, () => []);
    if (!showFriendOverlay) return byDay;
    for (const friend of friends) {
      if (!friend.visible) continue;
      for (const fs of friend.slots) {
        for (const m of fs.meetings) {
          byDay[m.day]!.push({
            friendName: friend.name,
            courseCode: fs.courseCode,
            group: fs.group,
            meeting: m,
          });
        }
      }
    }
    return byDay;
  }, [friends, showFriendOverlay]);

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
              className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40 hover:bg-[var(--pill-hover)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span id="plan-counter-label" className="px-2 text-xs font-bold tabular-nums">
              {solving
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
              className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40 hover:bg-[var(--pill-hover)]"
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
                      showToast(`Saved as Plan ${key}`);
                    }}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    style={
                      isSavedHere
                        ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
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
            className="glass-pill px-2.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            style={showGhostAlts ? { color: 'var(--accent)' } : { color: 'var(--text-muted)' }}
          >
            {showGhostAlts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Ghost Alts</span>
          </button>

          {friends.length > 0 && (
            <button
              id="btn-toggle-friend-overlay"
              type="button"
              onClick={() => setShowFriendOverlay(!showFriendOverlay)}
              className="glass-pill px-2.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={showFriendOverlay ? { color: 'var(--accent)' } : { color: 'var(--text-muted)' }}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Overlay ({visibleFriendsCount})</span>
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
        <span>
          Drag empty cells to block hours · Hover a class for Ghost Alternatives · Click a class to Pin or Mark Full
        </span>
        {stats && stats.rawCombinations > 0 && (
          <span className="font-mono tabular-nums">
            {stats.uniqueShapes} shapes collapsed from {stats.rawCombinations} raw combos · ← / → keys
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
                {selectedSlot.courseCode} {selectedSlot.group} ({selectedSlot.type})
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
                className="glass-pill px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <PinOff className="w-3.5 h-3.5" />
                <span>Unpin</span>
              </button>
            ) : (
              <button
                id="btn-inspector-pin"
                type="button"
                onClick={() => {
                  pinSlot(selectedSlot.componentId, selectedSlot.id);
                  showToast(`Pinned ${selectedSlot.courseCode} ${selectedSlot.group}`);
                }}
                className="px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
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
              className="px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ background: 'var(--danger)', color: '#fff' }}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Mark Full</span>
            </button>

            <button
              type="button"
              aria-label="Close slot inspector"
              onClick={() => setSelectedSlotId(null)}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-[var(--pill-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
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
              return (
                <div
                  key={d}
                  className="py-2.5 text-center border-l flex items-center justify-center gap-1.5"
                  style={{ borderColor: 'var(--glass-hairline)' }}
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
                </div>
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
                        e.preventDefault();
                        startDragCell(cellKey);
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
                  const top = (fb.meeting.startSlot - startTick) * ROW_HEIGHT_PX + 2;
                  const height = (fb.meeting.endSlot - fb.meeting.startSlot) * ROW_HEIGHT_PX - 4;
                  return (
                    <div
                      key={`friend-${day}-${idx}`}
                      className="absolute right-1 w-2.5 rounded-full pointer-events-none z-10"
                      style={{
                        top: `${top}px`,
                        height: `${Math.max(16, height)}px`,
                        background: 'var(--accent)',
                        opacity: 0.45,
                      }}
                      title={`Friend ${fb.friendName}: ${fb.courseCode} ${fb.group}`}
                    />
                  );
                })}

                {/* Ghost Alternative-Slot Overlays */}
                {ghostBlocksByDay[day]!.map((ghost, idx) => {
                  const top = (ghost.meeting.startSlot - startTick) * ROW_HEIGHT_PX + 2;
                  const height = (ghost.meeting.endSlot - ghost.meeting.startSlot) * ROW_HEIGHT_PX - 4;
                  const color = getCourseColor(ghost.option.courseCode, allCodes, theme);
                  return (
                    <button
                      key={`ghost-${ghost.option.id}-${idx}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        pinSlot(ghost.option.componentId, ghost.option.id);
                        setSelectedSlotId(ghost.option.id);
                        showToast(`Swapped to ${ghost.option.courseCode} ${ghost.option.group}`);
                      }}
                      className="absolute left-1 right-1 rounded-2xl px-2 py-1 text-left cursor-pointer z-20 transition-transform hover:scale-[1.01]"
                      style={{
                        top: `${top}px`,
                        height: `${Math.max(24, height)}px`,
                        background: color.glass,
                        border: `2px dashed ${color.solid}`,
                        color: color.text,
                      }}
                    >
                      <div className="text-[11px] font-bold truncate leading-tight flex items-center gap-1">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>Alt: {ghost.option.group}</span>
                      </div>
                      {height >= 42 && (
                        <div className="text-[10px] truncate opacity-80">
                          Click to swap · {ghost.meeting.weeksLabel}
                        </div>
                      )}
                    </button>
                  );
                })}

                {/* Placed Class Capsules */}
                {blocksByDay[day]!.map((block) => {
                  const top = (block.meeting.startSlot - startTick) * ROW_HEIGHT_PX + 2;
                  const height = (block.meeting.endSlot - block.meeting.startSlot) * ROW_HEIGHT_PX - 4;
                  const widthPct = 100 / block.laneCount;
                  const leftPct = block.laneIdx * widthPct;

                  const color = getCourseColor(block.slot.courseCode, allCodes, theme);
                  const isPinned = pinnedSlots[block.slot.componentId] === block.slot.id;
                  const isSelected = selectedSlotId === block.slot.id;
                  const groupNames = block.equivGroups.map((g) => g.group).join('/');
                  const isOnline = block.slot.mode === 'online';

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
                        background: color.glass,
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
                        {isPinned && <span title="Pinned / Registered">📌</span>}
                      </div>

                      {height >= 44 && (
                        <div className="text-[11px] truncate opacity-85 leading-tight mt-0.5">
                          {block.laneCount > 1
                            ? block.meeting.weeksLabel
                            : `${isOnline ? 'Online' : block.meeting.room} · ${block.meeting.weeksLabel}`}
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
                          style={{ background: color.solid, color: '#fff' }}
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
