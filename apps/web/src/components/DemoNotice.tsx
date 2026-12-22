import { Info } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

/** Sample classes look real, so say plainly that they aren't the student's own. */
export function DemoNotice({ onOpenImport }: { onOpenImport: () => void }) {
  const isDemo = usePlannerStore((s) => s.catalog.every((c) => c.source === 'demo'));
  if (!isDemo) return null;
  return (
    <div
      id="demo-notice"
      className="glass-island rounded-[22px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <span className="inline-flex items-center gap-2">
        <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
        <span>
          <strong>These are sample classes.</strong> Load your real UTAR courses before you plan or register.
        </span>
      </span>
      <button
        id="btn-demo-load-real"
        type="button"
        onClick={onOpenImport}
        className="px-3.5 py-1.5 rounded-full font-semibold cursor-pointer"
        style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
      >
        Load My Courses
      </button>
    </div>
  );
}
