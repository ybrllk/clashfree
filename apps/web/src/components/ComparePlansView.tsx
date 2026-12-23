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

  return (
    <div
      className="rounded-2xl overflow-hidden border"
      style={{ borderColor: 'var(--glass-hairline)', background: 'var(--glass-bg-subtle)' }}
    >
      <div
        className="grid text-[10px] font-mono border-b py-1"
        style={{
          gridTemplateColumns: '36px repeat(5, minmax(0, 1fr))',
          borderColor: 'var(--glass-hairline)',
          color: 'var(--text-muted)',
        }}
      >
        <div />
        {['08:00', '10:00', '12:00', '14:00', '16:00'].map((t) => (
          <div key={t} className="pl-1 border-l truncate" style={{ borderColor: 'var(--glass-hairline)' }}>
            {t}
          </div>
        ))}
      </div>
      <div className="divide-y" style={{ borderColor: 'var(--glass-hairline)' }}>
        {Array.from({ length: numDays }, (_, day) => {
          const items = timetable.slots.flatMap((s) =>
            s.meetings
              .filter((m) => m.day === day)
              .map((m) => ({ slot: s, meeting: m }))
          );
          return (
            <div
              key={day}
              className="grid h-[38px]"
              style={{
                gridTemplateColumns: '36px minmax(0, 1fr)',
                borderColor: 'var(--glass-hairline)',
              }}
            >
              <div
                className="text-[11px] font-bold flex items-center justify-center border-r"
                style={{ borderColor: 'var(--glass-hairline)', color: 'var(--text-secondary)' }}
              >
                {DAY_NAMES[day]}
              </div>
              <div className="relative">
                {layoutLanes(items, (it) => gridSpan(it.meeting)).map(({ item: it, laneIdx, laneCount }, idx) => {
                  const topPct = (laneIdx / laneCount) * 100;
                  const heightPct = 100 / laneCount;

                  const drawn = gridSpan(it.meeting);
                  const leftPct = Math.max(0, ((drawn.startSlot - startSlot) / span) * 100);
                  const widthPct = Math.max(
                    8,
                    ((drawn.endSlot - drawn.startSlot) / span) * 100
                  );
                  const color = getCourseColor(it.slot.courseCode, allCodes, theme);
                  return (
                    <div
                      key={`${it.slot.id}-${idx}`}
                      className="absolute rounded-md px-1 overflow-hidden text-[10px] font-bold leading-tight flex flex-col justify-center"
                      style={{
                        left: `calc(${leftPct}% + 1px)`,
                        width: `calc(${widthPct}% - 2px)`,
                        top: `calc(${topPct}% + 2px)`,
                        height: `calc(${heightPct}% - 4px)`,
                        background: color.glass,
                        border: `1px solid ${color.border}`,
                        color: color.text,
                      }}
                      title={`${it.slot.courseCode} ${it.slot.group} · ${formatMeetingTimeRange(it.meeting)}`}
                    >
                      <div className="truncate">
                        {laneCount > 1 ? `${it.slot.courseCode.slice(-4)} ${it.slot.group}` : it.slot.courseCode.slice(-4)}
                      </div>
                    </div>
                  );
                })}
              </div>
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
      <div className="glass-island rounded-[28px] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold tracking-tight">Plan A · B · C</h2>
        {currentTT && (
          <div className="flex items-center gap-1.5 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>Save Plan #{selectedPlanIndex + 1} as</span>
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
                {key}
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
                className="glass-island rounded-[28px] p-6 flex flex-col items-center justify-center text-center gap-3 min-h-[320px]"
              >
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-muted)' }}
                >
                  <Bookmark className="w-5 h-5" />
                </div>
                <div className="text-sm font-bold">Plan {key}</div>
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
                    Save Plan #{selectedPlanIndex + 1}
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
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">{saved.label}</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums"
                    style={{ background: 'var(--pill-bg)', color: 'var(--text-muted)' }}
                  >
                    {saved.savedAt}
                  </span>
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
