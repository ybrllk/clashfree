import { useState } from 'react';
import {
  DAY_NAMES,
  buildManualCourse,
  parseUtarHtmlPages,
  type ClassMode,
  type ComponentType,
  type DayIndex,
  type ManualSlotDraft,
} from '@clashfree/core';
import { CheckCircle2, FileCode2, Plus, Puzzle, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

interface ImportModalProps {
  initialTab?: 'html' | 'manual' | 'demo';
  onClose: () => void;
}

const DEFAULT_MANUAL_SLOT: ManualSlotDraft = {
  type: 'L',
  group: 'L1',
  slotNumber: '1',
  mode: 'physical',
  day: 0,
  startTime: '10:00',
  endTime: '12:00',
  weeks: '1-14',
  room: 'KB207',
};

export function ImportModal({ initialTab = 'html', onClose }: ImportModalProps) {
  const importCourses = usePlannerStore((s) => s.importCourses);
  const addManualCourse = usePlannerStore((s) => s.addManualCourse);
  const resetToDemoCatalog = usePlannerStore((s) => s.resetToDemoCatalog);
  const setTrimesterLabel = usePlannerStore((s) => s.setTrimesterLabel);
  const lastExtensionSyncAt = usePlannerStore((s) => s.lastExtensionSyncAt);
  const showToast = usePlannerStore((s) => s.showToast);

  const [tab, setTab] = useState<'html' | 'manual' | 'demo'>(initialTab);

  // HTML import state
  const [htmlInput, setHtmlInput] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [htmlFeedback, setHtmlFeedback] = useState<string | null>(null);

  // Manual builder state
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [creditHours, setCreditHours] = useState(3);
  const [slots, setSlots] = useState<ManualSlotDraft[]>([{ ...DEFAULT_MANUAL_SLOT }]);
  const [manualError, setManualError] = useState<string | null>(null);

  const handleParseHtml = (pages: string[]) => {
    const res = parseUtarHtmlPages(pages);
    if (res.courses.length === 0) {
      setHtmlFeedback(
        'No UTAR courses detected. Make sure you copied/saved the UnitReg masterSchedule.jsp or FGO course list HTML.'
      );
      return;
    }
    importCourses(res.courses, replaceExisting, true);
    setTrimesterLabel(`Imported (${res.courses.length} courses)`);
    showToast(`Imported ${res.courses.length} courses (${res.rawRowCount} meetings)`);
    onClose();
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const contents = await Promise.all(Array.from(files).map((f) => f.text()));
    handleParseHtml(contents);
  };

  const handleCreateManual = () => {
    const { course, error } = buildManualCourse({ code, name, creditHours, slots });
    if (error || !course) {
      setManualError(error ?? 'Invalid course details.');
      return;
    }
    addManualCourse(course);
    showToast(`Added ${course.code} (${course.name}) to catalog`);
    onClose();
  };

  const updateSlot = <K extends keyof ManualSlotDraft>(idx: number, key: K, val: ManualSlotDraft[K]) => {
    setSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, [key]: val } : s)));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        id="import-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Import and Manage Courses"
        className="glass-modal w-full max-w-2xl rounded-[30px] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold tracking-tight">Import &amp; Manage Courses</h2>
          <button
            type="button"
            aria-label="Close import modal"
            onClick={onClose}
            className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Modal Tabs */}
        <div className="glass-pill p-1 rounded-full inline-flex items-center gap-1">
          {[
            { id: 'html' as const, label: 'UTAR HTML (UnitReg / FGO)', icon: FileCode2 },
            { id: 'manual' as const, label: 'Manual Course Builder', icon: Plus },
            { id: 'demo' as const, label: 'Demo & Extension Sync', icon: Puzzle },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              id={`import-tab-${id}`}
              type="button"
              onClick={() => setTab(id)}
              className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={
                tab === id
                  ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: UTAR HTML PASTE / FILE UPLOAD */}
        {tab === 'html' && (
          <div className="space-y-3 text-xs">
            <p style={{ color: 'var(--text-secondary)' }}>
              Upload one or more saved <strong>UTAR UnitReg</strong> (<code className="font-mono">masterSchedule.jsp</code>) or{' '}
              <strong>FGO</strong> HTML pages, or paste the raw HTML below. Multi-session <code className="font-mono">subRow</code>{' '}
              slots and week ranges are parsed automatically.
            </p>

            <label
              className="flex flex-col items-center justify-center gap-1.5 p-5 rounded-2xl border-2 border-dashed cursor-pointer transition-colors hover:bg-[var(--pill-bg)]"
              style={{ borderColor: 'var(--glass-hairline)' }}
            >
              <Upload className="w-5 h-5" style={{ color: 'var(--accent)' }} />
              <span className="font-semibold">Click to upload .html file(s)</span>
              <span style={{ color: 'var(--text-muted)' }}>Supports selecting multiple paginated UnitReg pages at once</span>
              <input
                id="input-html-files"
                type="file"
                accept=".html,.htm,.txt"
                multiple
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
            </label>

            <textarea
              id="textarea-utar-html"
              value={htmlInput}
              onChange={(e) => setHtmlInput(e.target.value)}
              rows={5}
              placeholder='Or paste HTML containing <div id="overviewSector">...</div> or FGO table rows here...'
              className="glass-input w-full rounded-2xl p-3 font-mono text-xs"
            />

            {htmlFeedback && (
              <div className="p-3 rounded-2xl font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                {htmlFeedback}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span style={{ color: 'var(--text-secondary)' }}>Replace current catalog with imported courses</span>
              </label>

              <button
                id="btn-parse-html"
                type="button"
                disabled={!htmlInput.trim()}
                onClick={() => handleParseHtml([htmlInput])}
                className="px-4 py-2 rounded-full font-semibold cursor-pointer disabled:opacity-40"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Parse &amp; Import HTML
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: MANUAL COURSE BUILDER */}
        {tab === 'manual' && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <label className="sm:col-span-4 space-y-1">
                <span className="font-semibold">Course Code</span>
                <input
                  id="manual-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. UCCD3013"
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </label>
              <label className="sm:col-span-6 space-y-1">
                <span className="font-semibold">Course Name</span>
                <input
                  id="manual-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Machine Learning"
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-semibold">Credits</span>
                <input
                  id="manual-credits"
                  type="number"
                  min={1}
                  max={12}
                  value={creditHours}
                  onChange={(e) => setCreditHours(Number(e.target.value))}
                  className="glass-input w-full px-3 py-2 rounded-xl"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Class Slots ({slots.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setSlots((prev) => [
                      ...prev,
                      { ...DEFAULT_MANUAL_SLOT, group: `T${prev.length + 1}`, type: 'T', slotNumber: String(prev.length + 1) },
                    ])
                  }
                  className="glass-pill px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Slot Option</span>
                </button>
              </div>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {slots.map((s, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl grid grid-cols-2 sm:grid-cols-6 gap-2 items-end"
                    style={{ background: 'var(--pill-bg)' }}
                  >
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Type</span>
                      <select
                        value={s.type}
                        onChange={(e) => updateSlot(idx, 'type', e.target.value as ComponentType)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      >
                        <option value="L">Lecture (L)</option>
                        <option value="T">Tutorial (T)</option>
                        <option value="P">Practical (P)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Group</span>
                      <input
                        type="text"
                        value={s.group}
                        onChange={(e) => updateSlot(idx, 'group', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Day</span>
                      <select
                        value={s.day}
                        onChange={(e) => updateSlot(idx, 'day', Number(e.target.value) as DayIndex)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      >
                        {DAY_NAMES.map((d, i) => (
                          <option key={d} value={i}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Start</span>
                      <input
                        type="time"
                        value={s.startTime}
                        onChange={(e) => updateSlot(idx, 'startTime', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>End</span>
                      <input
                        type="time"
                        value={s.endTime}
                        onChange={(e) => updateSlot(idx, 'endTime', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <div className="flex items-center gap-1">
                      <label className="flex-1 space-y-1">
                        <span style={{ color: 'var(--text-muted)' }}>Mode</span>
                        <select
                          value={s.mode}
                          onChange={(e) => updateSlot(idx, 'mode', e.target.value as ClassMode)}
                          className="glass-input w-full px-2 py-1.5 rounded-lg"
                        >
                          <option value="physical">F2F</option>
                          <option value="online">Online</option>
                          <option value="hybrid">Hybrid</option>
                        </select>
                      </label>
                      {slots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSlots((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg cursor-pointer"
                          style={{ color: 'var(--danger)' }}
                          aria-label="Remove slot row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <label className="col-span-1 sm:col-span-3 space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Weeks (e.g. 1-14 or 1,3,5,7,9,11,13)</span>
                      <input
                        type="text"
                        value={s.weeks}
                        onChange={(e) => updateSlot(idx, 'weeks', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <label className="col-span-1 sm:col-span-3 space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Room / Venue</span>
                      <input
                        type="text"
                        value={s.room}
                        onChange={(e) => updateSlot(idx, 'room', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {manualError && (
              <div className="p-2.5 rounded-xl font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                {manualError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                id="btn-save-manual-course"
                type="button"
                onClick={handleCreateManual}
                className="px-4 py-2 rounded-full font-semibold cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Add Course &amp; Select
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: DEMO DATASET & EXTENSION BRIDGE */}
        {tab === 'demo' && (
          <div className="space-y-3 text-xs">
            <div className="p-4 rounded-2xl space-y-2" style={{ background: 'var(--pill-bg)' }}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">UTAR UnitReg Chrome / Edge Extension Bridge</span>
                <span
                  className="px-2 py-0.5 rounded-full font-semibold inline-flex items-center gap-1"
                  style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Listening
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>
                This web app is wired to receive verified multi-page course payloads directly from the Milestone 2 Manifest V3 extension via{' '}
                <code className="font-mono">CLASHFREE_EXTENSION_SYNC</code> — zero password handling, zero CORS hacks.
              </p>
              {lastExtensionSyncAt && (
                <div className="font-mono" style={{ color: 'var(--success)' }}>
                  Last verified sync: {lastExtensionSyncAt}
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3" style={{ background: 'var(--pill-bg)' }}>
              <div>
                <div className="font-bold text-sm">Built-in UTAR 7-Course Demo Catalog</div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Includes Odd/Even week labs, Physical vs Online lectures, multi-meeting slots, and equivalent backup groups.
                </p>
              </div>
              <button
                id="btn-reset-demo"
                type="button"
                onClick={() => {
                  resetToDemoCatalog();
                  showToast('Restored UTAR 7-course demo catalog');
                  onClose();
                }}
                className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Demo</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
