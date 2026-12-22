import { useMemo, useState } from 'react';
import {
  DAY_NAMES,
  PREFERENCE_PRESETS,
  describeSlotId,
  teachingDays,
  type SolverWeights,
} from '@clashfree/core';
import { Check, Plus, RotateCcw, ScanText, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { getCourseColor } from '../styles/colors';

interface CourseSidebarProps {
  onOpenManualBuilder: () => void;
  onOpenStructureScanner: () => void;
}

/** A faculty-wide UnitReg catalog has hundreds of courses; drawing them all makes typing lag */
const MAX_LISTED = 60;

const SLIDER_META: Array<{ key: keyof SolverWeights; label: string }> = [
  { key: 'campusDays', label: 'Fewest Physical Days' },
  { key: 'avoidEarly', label: 'Avoid Early (< 10 AM)' },
  { key: 'protectLunch', label: 'Protect Lunch (12–2 PM)' },
  { key: 'minimizeGaps', label: 'Minimize Dead Gaps' },
  { key: 'friendSync', label: 'Sync with Friends' },
];

export function CourseSidebar({ onOpenManualBuilder, onOpenStructureScanner }: CourseSidebarProps) {
  const catalog = usePlannerStore((s) => s.catalog);
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const toggleCourseSelection = usePlannerStore((s) => s.toggleCourseSelection);
  const weights = usePlannerStore((s) => s.weights);
  const setWeight = usePlannerStore((s) => s.setWeight);
  const setWeights = usePlannerStore((s) => s.setWeights);
  const blockedCells = usePlannerStore((s) => s.blockedCells);
  const setBlockedCellsBatch = usePlannerStore((s) => s.setBlockedCellsBatch);
  const pinnedSlots = usePlannerStore((s) => s.pinnedSlots);
  const registeredSlots = usePlannerStore((s) => s.registeredSlots);
  const hasFriends = usePlannerStore((s) => s.friends.length > 0);
  const fullSlots = usePlannerStore((s) => s.fullSlots);
  const onlineOnlyDays = usePlannerStore((s) => s.onlineOnlyDays);
  const toggleOnlineOnlyDay = usePlannerStore((s) => s.toggleOnlineOnlyDay);
  const unpinSlot = usePlannerStore((s) => s.unpinSlot);
  const restoreFullSlot = usePlannerStore((s) => s.restoreFullSlot);
  const clearAllConstraints = usePlannerStore((s) => s.clearAllConstraints);
  const theme = usePlannerStore((s) => s.theme);

  const [query, setQuery] = useState('');
  const [showSliders, setShowSliders] = useState(false);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const compact = q.replace(/\s+/g, ''); // "uccd 2044" finds UCCD2044
      return catalog.filter((c) => c.code.toLowerCase().includes(compact) || c.name.toLowerCase().includes(q));
    }
    if (catalog.length <= 12) return catalog;
    // In a long list, keep the student's own courses on top
    const picked = new Set(selectedCourseCodes);
    return [...catalog.filter((c) => picked.has(c.code)), ...catalog.filter((c) => !picked.has(c.code))];
  }, [catalog, query, selectedCourseCodes]);
  const listedCourses = filteredCatalog.slice(0, MAX_LISTED);

  const totalCredits = useMemo(
    () =>
      catalog
        .filter((c) => selectedCourseCodes.includes(c.code))
        .reduce((acc, c) => acc + c.creditHours, 0),
    [catalog, selectedCourseCodes]
  );

  const filterDays = useMemo(
    () => teachingDays(catalog.filter((c) => selectedCourseCodes.includes(c.code)), onlineOnlyDays),
    [catalog, selectedCourseCodes, onlineOnlyDays]
  );

  const registeredCount = Object.keys(registeredSlots).length;
  const removableCount =
    blockedCells.length +
    Object.keys(pinnedSlots).filter((id) => !registeredSlots[id]).length +
    fullSlots.length +
    onlineOnlyDays.length;

  return (
    <aside className="glass-island rounded-[28px] p-4 flex flex-col gap-4 min-w-0">
      {/* Courses Header */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight">Courses</h2>
            <span
              className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums"
              style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
            >
              {selectedCourseCodes.length} · {totalCredits} Cr
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              id="btn-sidebar-scan-structure"
              type="button"
              onClick={onOpenStructureScanner}
              className="tap glass-pill px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              title="Scan Programme Structure PDF or Screenshot"
              style={{ color: 'var(--accent)' }}
            >
              <ScanText className="w-3.5 h-3.5" />
              <span>Scan</span>
            </button>
            <button
              id="btn-sidebar-add-manual"
              type="button"
              onClick={onOpenManualBuilder}
              className="tap glass-pill px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            id="input-course-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code or course name..."
            className="glass-input w-full pl-8 pr-3 py-2 rounded-full text-xs"
          />
        </div>

        {/* Course List */}
        <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-0.5">
          {listedCourses.map((course) => {
            const selected = selectedCourseCodes.includes(course.code);
            const color = getCourseColor(course.code, selectedCourseCodes, theme);
            const compSummary = course.components
              .map((g) => `${g.type}(${g.options.length})`)
              .join(' · ');

            return (
              <button
                key={course.code}
                id={`course-toggle-${course.code}`}
                type="button"
                role="checkbox"
                aria-checked={selected}
                onClick={() => toggleCourseSelection(course.code)}
                className="w-full text-left px-3 py-2 rounded-2xl flex items-center gap-2.5 cursor-pointer transition-all"
                style={{
                  background: selected ? color.glass : 'var(--pill-bg)',
                  border: `1px solid ${selected ? color.border : 'var(--glass-hairline)'}`,
                }}
              >
                <span
                  className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center transition-colors"
                  style={{
                    background: selected ? color.solid : 'transparent',
                    border: `1.5px solid ${selected ? color.solid : 'var(--text-muted)'}`,
                    color: '#fff',
                  }}
                >
                  {selected && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold truncate">{course.code}</span>
                    <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {course.creditHours}cr
                    </span>
                  </div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                    {course.name}
                  </div>
                  <div className="text-[11px] truncate opacity-75" style={{ color: 'var(--text-muted)' }}>
                    {compSummary}
                  </div>
                </div>
              </button>
            );
          })}
          {filteredCatalog.length > MAX_LISTED && (
            <p className="text-xs text-center py-2" style={{ color: 'var(--text-muted)' }}>
              {filteredCatalog.length - MAX_LISTED} more. Type a code or name to find yours.
            </p>
          )}
          {filteredCatalog.length === 0 && (
            <p className="text-xs text-center py-4" style={{ color: 'var(--text-muted)' }}>
              No courses match &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </div>

      {/* Smart Ranking Presets & Sliders */}
      <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--glass-hairline)' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Smart Ranking</span>
          </div>
          <button
            id="btn-toggle-sliders"
            type="button"
            onClick={() => setShowSliders((v) => !v)}
            className="tap text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{showSliders ? 'Hide weights' : 'Fine-tune'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PREFERENCE_PRESETS.map((preset) => {
            const isMatch =
              weights.campusDays === preset.weights.campusDays &&
              weights.avoidEarly === preset.weights.avoidEarly &&
              weights.protectLunch === preset.weights.protectLunch &&
              weights.minimizeGaps === preset.weights.minimizeGaps &&
              // Without friends this weight does nothing, so it must not hide which preset is active
              (!hasFriends || weights.friendSync === preset.weights.friendSync);
            return (
              <button
                key={preset.id}
                id={`preset-${preset.id}`}
                type="button"
                title={preset.description}
                onClick={() => setWeights(preset.weights)}
                aria-pressed={isMatch}
                className="tap px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-all"
                style={
                  isMatch
                    ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                    : { background: 'var(--pill-bg)', color: 'var(--text-secondary)' }
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {showSliders && (
          <div className="space-y-2.5 pt-1">
            {SLIDER_META.map(({ key, label }) => (
              <label key={key} className="block space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                  <span className="font-mono font-semibold tabular-nums">{weights[key]}</span>
                </div>
                <input
                  id={`slider-${key}`}
                  type="range"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(e) => setWeight(key, Number(e.target.value))}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Online-Only Days Filter */}
      <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--glass-hairline)' }}>
        <div className="text-xs font-bold">No Physical Classes On</div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${filterDays.length}, minmax(0, 1fr))` }}>
          {filterDays.map((day) => {
            const active = onlineOnlyDays.includes(day);
            return (
              <button
                key={day}
                id={`online-only-day-${day}`}
                type="button"
                onClick={() => toggleOnlineOnlyDay(day)}
                aria-pressed={active}
                className="tap py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all"
                style={
                  active
                    ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                    : { background: 'var(--pill-bg)', color: 'var(--text-secondary)' }
                }
                title={`Allow only online classes on ${DAY_NAMES[day]}`}
              >
                {DAY_NAMES[day]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Constraints Chips */}
      {removableCount + registeredCount > 0 && (
        <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--glass-hairline)' }}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Active Filters</span>
            {removableCount > 0 && <button
              id="btn-clear-constraints"
              type="button"
              onClick={clearAllConstraints}
              className="tap text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--danger)' }}
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear all</span>
            </button>}
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {blockedCells.length > 0 && (
              <button
                id="btn-clear-blocked"
                type="button"
                title="Unblock all hours"
                onClick={() => setBlockedCellsBatch(blockedCells, false)}
                className="tap px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
              >
                <span>{blockedCells.length / 2} h blocked</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {Object.entries(pinnedSlots).map(([compId, optId]) => registeredSlots[compId] ? (
              <span
                key={compId}
                title="Registered. Undo this in Panic Mode"
                className="px-2 py-0.5 rounded-full font-medium"
                style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
              >
                🔒 {describeSlotId(optId)}
              </span>
            ) : (
              <button
                key={compId}
                type="button"
                onClick={() => unpinSlot(compId)}
                className="tap px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--pill-bg)', color: 'var(--accent)' }}
              >
                <span>📌 {describeSlotId(optId)}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            {fullSlots.map((optId) => (
              <button
                key={optId}
                type="button"
                onClick={() => restoreFullSlot(optId)}
                className="tap px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
              >
                <span>Full: {describeSlotId(optId)}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
