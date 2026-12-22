import { DAY_NAMES, describeComponentId, describeSlotId, formatMeetingTimeRange } from '@clashfree/core';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Lock,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { getCourseColor } from '../styles/colors';
import { copyToClipboard } from '../utils/browser';
import { ClashExplainerBanner } from './ClashExplainerBanner';

export function PanicModeView() {
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const planChanges = usePlannerStore((s) => s.planChanges);
  const solving = usePlannerStore((s) => s.solving);
  const setActiveTab = usePlannerStore((s) => s.setActiveTab);
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const registeredSlots = usePlannerStore((s) => s.registeredSlots);
  const fullSlots = usePlannerStore((s) => s.fullSlots);
  const toggleRegisteredSlot = usePlannerStore((s) => s.toggleRegisteredSlot);
  const markSlotFull = usePlannerStore((s) => s.markSlotFull);
  const restoreFullSlot = usePlannerStore((s) => s.restoreFullSlot);
  const theme = usePlannerStore((s) => s.theme);
  const showToast = usePlannerStore((s) => s.showToast);

  const activeTimetable = timetables[selectedPlanIndex] ?? null;
  const changeByComponent = new Map(planChanges.map((c) => [c.componentId, c]));

  const copyText = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    showToast(ok ? `Copied ${label}: ${text}` : `Couldn't copy. ${label} is ${text}`);
  };

  const totalComponents = activeTimetable?.slots.length ?? 0;
  const registeredCount = activeTimetable
    ? activeTimetable.slots.filter((s) => registeredSlots[s.componentId] === s.id).length
    : 0;
  const progressPct = totalComponents > 0 ? Math.round((registeredCount / totalComponents) * 100) : 0;

  return (
    <section className="space-y-4">
      {/* Header Banner */}
      <div className="glass-island rounded-[28px] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">Registration Day Panic Mode</h2>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Tap <strong>Mark Registered</strong> once UnitReg accepts a class. If a class is full, tap{' '}
                <strong>Slot Full!</strong> and ClashFree finds the closest timetable that keeps everything you registered.
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-xs font-bold tabular-nums">
              {registeredCount} / {totalComponents} Secured ({progressPct}%)
            </div>
            <div
              className="w-40 h-2 rounded-full overflow-hidden mt-1"
              style={{ background: 'var(--pill-bg)' }}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${progressPct}%`, background: 'var(--success)' }}
              />
            </div>
          </div>
        </div>

        {fullSlots.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t text-xs" style={{ borderColor: 'var(--glass-hairline)' }}>
            <span className="font-semibold" style={{ color: 'var(--danger)' }}>
              Marked Full ({fullSlots.length}):
            </span>
            {fullSlots.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => restoreFullSlot(id)}
                className="tap px-2.5 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
                title="Click to restore this slot"
              >
                <span>{describeSlotId(id)}</span>
                <RotateCcw className="w-3 h-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* What the last tap changed */}
      {planChanges.length > 0 && (
        <div
          id="panic-plan-changes"
          role="status"
          className="rounded-3xl p-4 text-xs space-y-1"
          style={{
            background: 'var(--warning-bg)',
            border: '1px solid color-mix(in srgb, var(--warning) 35%, transparent)',
          }}
        >
          <div className="font-bold" style={{ color: 'var(--warning)' }}>
            {planChanges.length === 1 ? '1 class changed' : `${planChanges.length} classes changed`}. Everything else stays the same.
          </div>
          {planChanges.map((c) => (
            <div key={c.componentId}>
              <strong>{describeComponentId(c.componentId)}</strong>: {c.from} → <strong>{c.to}</strong>
            </div>
          ))}
        </div>
      )}

      {/* Nothing to register yet */}
      {!activeTimetable && !solving && selectedCourseCodes.length === 0 && (
        <div className="glass-island rounded-[28px] p-6 text-center space-y-3">
          <div className="text-sm font-bold">No timetable to register yet</div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Pick your courses in the Planner first, then come back here on registration day.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            className="px-4 py-2 rounded-full text-xs font-semibold cursor-pointer"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            Go to Planner
          </button>
        </div>
      )}

      {/* Clash Explainer if all alternatives ran out */}
      <ClashExplainerBanner />

      {/* Registration Checklist Cards */}
      {activeTimetable && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {activeTimetable.slots.map((slot) => {
            const color = getCourseColor(slot.courseCode, selectedCourseCodes, theme);
            const isRegistered = registeredSlots[slot.componentId] === slot.id;
            const backups = (activeTimetable.equivalentGroups[slot.componentId] ?? []).filter(
              (b) => b.id !== slot.id
            );

            return (
              <div
                key={slot.id}
                id={`panic-card-${slot.componentId}`}
                className="glass-island rounded-[24px] p-4 space-y-3 transition-all"
                style={
                  isRegistered
                    ? { borderColor: 'var(--success)', boxShadow: '0 0 0 1px var(--success)' }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-10 rounded-full shrink-0"
                      style={{ background: color.solid }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold">{slot.courseCode}</span>
                        <span
                          className="px-2 py-0.5 rounded-full text-xs font-bold"
                          style={{ background: color.glass, color: color.text }}
                        >
                          {slot.group} · Slot #{slot.slotNumber}
                        </span>
                        {isRegistered && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                            style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Locked
                          </span>
                        )}
                        {changeByComponent.has(slot.componentId) && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                            style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}
                          >
                            Changed
                          </span>
                        )}
                      </div>
                      <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                        {slot.courseName} · {slot.mode.toUpperCase()}
                      </div>
                    </div>
                  </div>

                  {/* Quick Copy Buttons */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyText(slot.courseCode, 'Course Code')}
                      className="tap glass-pill px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(slot.slotNumber, 'Slot #')}
                      className="tap glass-pill px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>#{slot.slotNumber}</span>
                    </button>
                  </div>
                </div>

                {/* Meeting Times */}
                <div className="text-xs space-y-1 pl-5" style={{ color: 'var(--text-secondary)' }}>
                  {slot.meetings.map((m, idx) => (
                    <div key={idx} className="font-mono">
                      {DAY_NAMES[m.day]} {formatMeetingTimeRange(m)} · {m.room} · {m.weeksLabel}
                    </div>
                  ))}
                  {backups.length > 0 && (
                    <div className="pt-1 font-sans" style={{ color: 'var(--accent)' }}>
                      Same-time backup slots:{' '}
                      <strong>{backups.map((b) => `${b.group} (#${b.slotNumber})`).join(', ')}</strong>
                    </div>
                  )}
                </div>

                {/* Panic Actions */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    id={`panic-register-${slot.componentId}`}
                    type="button"
                    onClick={() => {
                      toggleRegisteredSlot(slot.componentId, slot.id);
                      showToast(
                        isRegistered
                          ? `Unlocked ${slot.courseCode} ${slot.group}`
                          : `Locked ${slot.courseCode} ${slot.group} as Registered`
                      );
                    }}
                    className="tap flex-1 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    style={
                      isRegistered
                        ? { background: 'var(--success-fill)', color: 'var(--accent-fg)' }
                        : { background: 'var(--pill-bg)', color: 'var(--text-primary)' }
                    }
                  >
                    {isRegistered ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{isRegistered ? 'Registered (Locked)' : 'Mark Registered'}</span>
                  </button>

                  {!isRegistered && (
                    <button
                      id={`panic-full-${slot.componentId}`}
                      type="button"
                      onClick={() => {
                        markSlotFull(slot.id, slot.componentId);
                        showToast(`Marked ${slot.courseCode} ${slot.group} (#${slot.slotNumber}) full`);
                      }}
                      className="tap px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      style={{ background: 'var(--danger-fill)', color: 'var(--accent-fg)' }}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Slot Full!</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
