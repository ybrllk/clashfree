import { useMemo } from 'react';
import { DAY_NAMES, formatMeetingTimeRange, gridSpan, layoutLanes, type GroupedTimetable } from '@clashfree/core';
import { Bookmark, CheckCircle2, Trash2 } from 'lucide-react';
import { usePlannerStore, type PlanSlotKey } from '../store/usePlannerStore';
import { getCourseColor } from '../styles/colors';

function MiniTimetablePreview({
  timetable,
  allCodes,
  theme,
}: {
  timetable: GroupedTimetable;
  allCodes: string[];
  theme: 'light' | 'dark';
}) {
  const meetings = timetable.slots.flatMap((s) => s.meetings);
  const startSlot = Math.min(2, ...meetings.map((m) => m.startSlot)); // 08:00 or earlier
  const endSlot = Math.max(22, ...meetings.map((m) => m.endSlot)); // 18:00 or later
  const span = endSlot - startSlot;
  const numDays = Math.max(5, ...meetings.map((m) => m.day + 1));
  const columns = { gridTemplateColumns: `repeat(${numDays}, minmax(0, 1fr))` };

  return (
    <div
      className="rounded-2xl overflow-hidden border"
      style={{ borderColor: 'var(--glass-hairline)', background: 'var(--glass-bg-subtle)' }}
    >
      <div
        className="grid text-[11px] font-bold text-center border-b py-1"
        style={{ ...columns, borderColor: 'var(--glass-hairline)', color: 'var(--text-secondary)' }}
      >
        {DAY_NAMES.slice(0, numDays).map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid relative h-[190px]" style={columns}>
        {Array.from({ length: numDays }, (_, day) => {
          const items = timetable.slots.flatMap((s) =>
            s.meetings
              .filter((m) => m.day === day)
              .map((m) => ({ slot: s, meeting: m }))
          );
          return (
            <div
              key={day}
              className="relative border-l first:border-l-0"
              style={{ borderColor: 'var(--glass-hairline)' }}
            >
              {layoutLanes(items, (it) => gridSpan(it.meeting)).map(({ item: it, laneIdx, laneCount }, idx) => {
                const widthPct = 100 / laneCount;
                const leftPct = laneIdx * widthPct;

                const drawn = gridSpan(it.meeting);
                const topPct = Math.max(0, ((drawn.startSlot - startSlot) / span) * 100);
                const heightPct = Math.max(
                  10,
                  ((drawn.endSlot - drawn.startSlot) / span) * 100
                );
                const color = getCourseColor(it.slot.courseCode, allCodes, theme);
                return (
                  <div
                    key={`${it.slot.id}-${idx}`}
                    className="absolute rounded-lg px-1 py-0.5 overflow-hidden text-[10px] font-bold leading-tight"
                    style={{
                      top: `${topPct}%`,
                      height: `${heightPct}%`,
                      left: `calc(${leftPct}% + 2px)`,
                      width: `calc(${widthPct}% - 4px)`,
                      background: color.glass,
                      border: `1px solid ${color.border}`,
                      color: color.text,
                    }}
                    title={`${it.slot.courseCode} ${it.slot.group} · ${formatMeetingTimeRange(it.meeting)}`}
                  >
                    <div className="truncate">{laneCount > 1 ? it.slot.group : it.slot.courseCode.slice(-4)}</div>
                    <div className="truncate opacity-80">{laneCount > 1 ? it.meeting.weeksLabel : it.slot.group}</div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ComparePlansView() {
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const savedPlans = usePlannerStore((s) => s.savedPlans);
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const savePlanBookmark = usePlannerStore((s) => s.savePlanBookmark);
  const removePlanBookmark = usePlannerStore((s) => s.removePlanBookmark);
  const loadPlan = usePlannerStore((s) => s.loadPlan);
  const setActiveTab = usePlannerStore((s) => s.setActiveTab);
  const theme = usePlannerStore((s) => s.theme);
  const showToast = usePlannerStore((s) => s.showToast);

  // Same color per course as in the Planner, plus colors for courses only a saved plan has
  const allCodes = useMemo(
    () =>
      Array.from(
        new Set([
          ...selectedCourseCodes,
          ...Object.values(savedPlans).flatMap((p) => p.timetable.slots.map((s) => s.courseCode)),
        ])
      ),
    [selectedCourseCodes, savedPlans]
  );
  const currentTT = timetables[selectedPlanIndex] ?? null;

  const activateBookmark = (tt: GroupedTimetable, label: string) => {
    const missing = loadPlan(tt);
    if (missing.length > 0) {
      showToast(`${label} can't be used: ${missing.join(', ')} no longer offered`);
      return;
    }
    setActiveTab('panic');
    showToast(`${label} is ready. Register its classes one by one`);
  };

  return (
    <section className="space-y-4">
      <div className="glass-island rounded-[28px] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-tight">Plan A · Plan B · Plan C Comparison</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Bookmark up to 3 favorite timetables before bidding day so you can compare campus days, gaps, and backup options side-by-side.
          </p>
        </div>
        {currentTT && (
          <div className="flex items-center gap-1.5 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Quick-save active Plan #{selectedPlanIndex + 1} as:</span>
            {(['A', 'B', 'C'] as PlanSlotKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  savePlanBookmark(key, currentTT);
                  showToast(`Saved current plan as Plan ${key}`);
                }}
                className="glass-pill px-3 py-1 rounded-full font-semibold cursor-pointer"
              >
                Plan {key}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(['A', 'B', 'C'] as PlanSlotKey[]).map((key) => {
          const saved = savedPlans[key];
          if (!saved) {
            return (
              <div
                key={key}
                className="glass-island rounded-[28px] p-6 flex flex-col items-center justify-center text-center gap-3 min-h-[340px]"
              >
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-muted)' }}
                >
                  <Bookmark className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-bold">Plan {key} Empty</div>
                  <p className="text-xs max-w-[220px]" style={{ color: 'var(--text-secondary)' }}>
                    Save any ranked timetable from the Planner view to compare it here.
                  </p>
                </div>
                {currentTT && (
                  <button
                    type="button"
                    onClick={() => {
                      savePlanBookmark(key, currentTT);
                      showToast(`Saved as Plan ${key}`);
                    }}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    Save Current Plan Here
                  </button>
                )}
              </div>
            );
          }

          const { timetable } = saved;
          const s = timetable.score;
          return (
            <div key={key} className="glass-island rounded-[28px] p-4 space-y-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{saved.label}</span>
                    <span
                      className="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums"
                      style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                    >
                      {s.total} pts
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Saved {saved.savedAt}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${saved.label}`}
                  onClick={() => removePlanBookmark(key)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-[var(--danger-bg)]"
                  style={{ color: 'var(--danger)' }}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <MiniTimetablePreview timetable={timetable} allCodes={allCodes} theme={theme} />

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-2xl" style={{ background: 'var(--pill-bg)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>Physical Days</div>
                  <div className="font-bold text-sm tabular-nums">{s.physicalDayCount} / 5</div>
                </div>
                <div className="p-2.5 rounded-2xl" style={{ background: 'var(--pill-bg)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>Total Gaps</div>
                  <div className="font-bold text-sm tabular-nums">{s.totalGapMinutes} min</div>
                </div>
                <div className="p-2.5 rounded-2xl" style={{ background: 'var(--pill-bg)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>Free Days</div>
                  <div className="font-bold truncate">
                    {s.freeDays.length > 0 ? s.freeDays.map((d) => DAY_NAMES[d]).join(', ') : 'None'}
                  </div>
                </div>
                <div className="p-2.5 rounded-2xl" style={{ background: 'var(--pill-bg)' }}>
                  <div style={{ color: 'var(--text-muted)' }}>Lunch-Free Days</div>
                  <div className="font-bold text-sm tabular-nums">{s.lunchFreeDays} / 5</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => activateBookmark(timetable, saved.label)}
                className="mt-auto w-full py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Use in Panic Mode</span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
