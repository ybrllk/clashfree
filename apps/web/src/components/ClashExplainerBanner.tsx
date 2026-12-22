import { describeComponentId } from '@clashfree/core';
import { AlertCircle, RotateCcw, Wand2 } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

export function ClashExplainerBanner() {
  const explanation = usePlannerStore((s) => s.explanation);
  const applyRelaxation = usePlannerStore((s) => s.applyRelaxation);
  const clearAllConstraints = usePlannerStore((s) => s.clearAllConstraints);
  const showToast = usePlannerStore((s) => s.showToast);

  if (!explanation) return null;

  return (
    <div
      id="clash-explainer-banner"
      className="rounded-3xl p-4 space-y-3"
      style={{
        background: 'var(--danger-bg)',
        border: '1px solid color-mix(in srgb, var(--danger) 35%, transparent)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--danger)' }} />
          <span className="text-sm font-bold" style={{ color: 'var(--danger)' }}>
            No clash-free timetable fits
          </span>
        </div>
        <button
          id="btn-explainer-clear-all"
          type="button"
          onClick={clearAllConstraints}
          className="tap glass-pill px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Clear all filters</span>
        </button>
      </div>

      {explanation.zeroDomainComponents.length > 0 && (
        <div className="space-y-1 text-xs">
          {explanation.zeroDomainComponents.map((z) => (
            <div key={z.componentId} style={{ color: 'var(--text-primary)' }}>
              <strong>{describeComponentId(z.componentId)}:</strong> {z.reason}
            </div>
          ))}
        </div>
      )}

      {explanation.conflicts.length > 0 && (
        <div id="clash-reasons" className="space-y-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
          {explanation.conflicts.map((reason) => (
            <div key={reason}>{reason}</div>
          ))}
        </div>
      )}

      {explanation.suggestions.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            <Wand2 className="w-3.5 h-3.5" />
            <span>Tap one fix to get timetables back:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {explanation.suggestions.map((sug) => (
              <button
                key={sug.id}
                id={`fix-${sug.id}`}
                type="button"
                onClick={() => {
                  applyRelaxation(sug);
                  showToast(`Applied fix: ${sug.label}`);
                }}
                className="tap px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer shadow-sm transition-transform active:scale-95"
                style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                title={sug.detail}
              >
                {sug.label} ({sug.recoveredShapes.toLocaleString()}
                {sug.recoveredIsLowerBound ? '+' : ''} {sug.recoveredShapes === 1 ? 'plan' : 'plans'})
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          No single change is enough. Clear all filters, or untick a course.
        </p>
      )}
    </div>
  );
}
