import { useEffect, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

/** On phones the timetable sits below the whole course panel, so offer a one-tap way to it. */
export function MobileTimetableJump({ targetId }: { targetId: string }) {
  const planCount = usePlannerStore((s) => s.timetables.length);
  const [gridInView, setGridInView] = useState(true);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    // Counts as "in view" from the moment its top edge clears the bottom fifth of the screen
    const observer = new IntersectionObserver(([entry]) => setGridInView(entry!.isIntersecting), {
      rootMargin: '0px 0px -20% 0px',
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  if (gridInView || planCount === 0) return null;
  return (
    <button
      id="btn-jump-to-timetable"
      type="button"
      onClick={() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      className="lg:hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg cursor-pointer whitespace-nowrap"
      style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
    >
      <ArrowDown className="w-3.5 h-3.5" />
      <span>See my timetable</span>
    </button>
  );
}
