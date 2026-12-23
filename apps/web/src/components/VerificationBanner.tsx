import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

export function VerificationBanner() {
  const report = usePlannerStore((s) => s.verificationReport);
  const dismissVerificationReport = usePlannerStore((s) => s.dismissVerificationReport);

  if (!report) return null;

  const hasIssues =
    report.missingSelectedCodes.length > 0 || report.changedPinnedSlots.length > 0;

  return (
    <div
      id="unitreg-verification-banner"
      className="rounded-3xl p-3.5 space-y-2 text-xs"
      style={{
        background: hasIssues ? 'var(--warning-bg)' : 'var(--success-bg)',
        border: `1px solid color-mix(in srgb, ${hasIssues ? 'var(--warning)' : 'var(--success)'} 35%, transparent)`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold">
          {hasIssues ? (
            <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--warning)' }} />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success)' }} />
          )}
          <span style={{ color: hasIssues ? 'var(--warning)' : 'var(--success)' }}>
            UnitReg Verified · {report.totalVerifiedCourses} courses
          </span>
        </div>
        <button
          type="button"
          aria-label="Dismiss verification report"
          onClick={dismissVerificationReport}
          className="tap w-6 h-6 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-[var(--pill-hover)]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {(report.confirmedSelectedCodes.length > 0 || report.missingSelectedCodes.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {report.confirmedSelectedCodes.map((code) => (
            <span
              key={code}
              className="px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold"
              style={{ background: 'var(--glass-bg)', color: 'var(--success)' }}
            >
              ✓ {code}
            </span>
          ))}
          {report.missingSelectedCodes.map((code) => (
            <span
              key={code}
              className="px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold"
              style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
              title="Not offered in UnitReg"
            >
              ✕ {code}
            </span>
          ))}
        </div>
      )}

      {report.changedPinnedSlots.length > 0 && (
        <ul className="list-disc pl-5 space-y-0.5" style={{ color: 'var(--text-primary)' }}>
          {report.changedPinnedSlots.map((c) => (
            <li key={c.componentId}>{c.detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
