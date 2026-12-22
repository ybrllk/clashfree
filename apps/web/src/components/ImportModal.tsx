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
import { CheckCircle2, FileCode2, Plus, Puzzle, RotateCcw, ScanText, Trash2, Upload } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { ModalShell } from './ModalShell';
import { StructureScannerPanel } from './StructureScannerPanel';

export type ImportModalTab = 'demo' | 'structure' | 'html' | 'manual';

interface ImportModalProps {
  initialTab?: ImportModalTab;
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
  const extensionDetected = usePlannerStore((s) => s.extensionDetected);
  const showToast = usePlannerStore((s) => s.showToast);
  const hasOwnCourses = usePlannerStore((s) => s.catalog.some((c) => c.source !== 'demo'));
  const [confirmDemo, setConfirmDemo] = useState(false);

  const [tab, setTab] = useState<ImportModalTab>(initialTab);

  // HTML import state
  const [htmlInput, setHtmlInput] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [htmlFeedback, setHtmlFeedback] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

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
        'No UTAR courses found in this file. Save the UnitReg "Course Timetable Preview" page (Ctrl + S) and upload that file.'
      );
      return;
    }
    setHtmlFeedback(null);
    importCourses(res.courses, replaceExisting, true);
    setTrimesterLabel(`Imported (${res.courses.length} courses)`);
    const nothingPicked = usePlannerStore.getState().selectedCourseCodes.length === 0;
    showToast(
      `Imported ${res.courses.length} courses${nothingPicked ? ". Now tick the ones you're taking" : ''}`
    );
    if (res.warnings.length > 0) setImportWarnings(res.warnings);
    else onClose();
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      handleParseHtml(await Promise.all(Array.from(files).map((f) => f.text())));
    } catch {
      setHtmlFeedback("Couldn't read that file. Save the page again and retry.");
    }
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
    <ModalShell id="import-modal" label="Import and Manage Courses" title="Import &amp; Manage Courses" onClose={onClose}>
        {/* Segmented Modal Tabs */}
        <div className="glass-pill p-1 rounded-full inline-flex items-center gap-1 flex-wrap">
          {[
            { id: 'demo' as const, label: 'UnitReg Live Sync', icon: Puzzle },
            { id: 'structure' as const, label: 'Scan PDF / Shot', icon: ScanText },
            { id: 'html' as const, label: 'UTAR HTML', icon: FileCode2 },
            { id: 'manual' as const, label: 'Manual Builder', icon: Plus },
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

        {/* TAB: PROGRAMME STRUCTURE PDF / SCREENSHOT SCANNER */}
        {tab === 'structure' && <StructureScannerPanel onComplete={onClose} />}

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
                onChange={(e) => {
                  const input = e.currentTarget;
                  // Clearing the value lets the same file be picked again after a failed try
                  void handleFileUpload(input.files).finally(() => {
                    input.value = '';
                  });
                }}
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

            {importWarnings.length > 0 && (
              <div
                id="import-warnings"
                className="p-3 rounded-2xl space-y-1.5"
                style={{ background: 'var(--warning-bg)', color: 'var(--text-primary)' }}
              >
                <div className="font-bold" style={{ color: 'var(--warning)' }}>
                  Imported, but check {importWarnings.length === 1 ? 'this' : `these ${importWarnings.length}`} on UnitReg:
                </div>
                <ul className="list-disc pl-4 max-h-32 overflow-y-auto">
                  {importWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                <button type="button" onClick={onClose} className="glass-pill px-3 py-1 rounded-full font-semibold cursor-pointer">
                  Done
                </button>
              </div>
            )}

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
                    <label className="col-span-2 sm:col-span-1 space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Slot no.</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={s.slotNumber}
                        onChange={(e) => updateSlot(idx, 'slotNumber', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <label className="col-span-1 sm:col-span-3 space-y-1">
                      <span style={{ color: 'var(--text-muted)' }}>Weeks (e.g. 1-14 or 1,3,5,7,9,11,13)</span>
                      <input
                        type="text"
                        value={s.weeks}
                        onChange={(e) => updateSlot(idx, 'weeks', e.target.value)}
                        className="glass-input w-full px-2 py-1.5 rounded-lg"
                      />
                    </label>
                    <label className="col-span-1 sm:col-span-2 space-y-1">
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

        {/* TAB 3: LIVE UNITREG EXTENSION SYNC & DEMO */}
        {tab === 'demo' && (
          <div className="space-y-3 text-xs">
            <div className="p-4 rounded-2xl space-y-3" style={{ background: 'var(--pill-bg)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm">UTAR UnitReg Live Sync (Chrome / Edge Extension)</span>
                <span
                  className="px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1"
                  style={
                    extensionDetected
                      ? { background: 'var(--success-bg)', color: 'var(--success)' }
                      : { background: 'var(--warning-bg)', color: 'var(--warning)' }
                  }
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {extensionDetected ? 'Extension Connected' : 'Extension Not Installed'}
                </span>
              </div>

              <p style={{ color: 'var(--text-secondary)' }}>
                Log in directly on UTAR&apos;s official <code className="font-mono">unitreg.utar.edu.my</code> site
                (ClashFree never sees your password). The extension opens the <strong>Course Timetable Preview</strong> and captures each page you view, then
                sends the offered courses here with one click.
              </p>

              {extensionDetected ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    id="btn-modal-sync-unitreg"
                    type="button"
                    onClick={() => {
                      window.postMessage({ type: 'CLASHFREE_REQUEST_UNITREG_SYNC' }, window.location.origin);
                      showToast('Opening UTAR UnitReg — log in to auto-sync offered courses');
                      onClose();
                    }}
                    className="px-4 py-2 rounded-full font-semibold cursor-pointer shadow-sm"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Open UTAR UnitReg &amp; Verify Courses
                  </button>
                  {lastExtensionSyncAt && (
                    <span className="font-mono text-[11px]" style={{ color: 'var(--success)' }}>
                      Last verified: {new Date(lastExtensionSyncAt).toLocaleString()}
                    </span>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 pt-1">
                  <ol className="list-decimal pl-4 space-y-1" style={{ color: 'var(--text-primary)' }}>
                    <li>
                      Download and unzip{' '}
                      <a
                        id="link-download-extension"
                        href="./clashfree-extension.zip"
                        download="clashfree-extension.zip"
                        className="font-bold underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        clashfree-extension.zip
                      </a>
                    </li>
                    <li>
                      Open <code className="font-mono">chrome://extensions</code> (or <code className="font-mono">edge://extensions</code>) and turn on <strong>Developer mode</strong>
                    </li>
                    <li>
                      Click <strong>Load unpacked</strong>, pick the unzipped folder, then refresh this page!
                    </li>
                  </ol>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    <strong>Already installed it?</strong> Versions before 0.2.0 don&apos;t work on this address. Remove the old one
                    and load this one instead. On a phone, use <strong>UTAR HTML</strong> or <strong>Manual Builder</strong>.
                  </p>
                  <a
                    href="./clashfree-extension.zip"
                    download="clashfree-extension.zip"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold shadow-sm"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <Upload className="w-3.5 h-3.5 rotate-180" />
                    <span>Download Chrome / Edge Extension (.zip)</span>
                  </a>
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
                  if (hasOwnCourses && !confirmDemo) {
                    setConfirmDemo(true);
                    return;
                  }
                  resetToDemoCatalog();
                  showToast('Restored UTAR 7-course demo catalog');
                  onClose();
                }}
                className="glass-pill px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{confirmDemo ? 'Erase my courses and load demo?' : 'Reload Demo'}</span>
              </button>
            </div>
          </div>
        )}
    </ModalShell>
  );
}
