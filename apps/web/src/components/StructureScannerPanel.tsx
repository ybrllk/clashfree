import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  extractCoursesFromStructureText,
  type StructureExtractionResult,
} from '@clashfree/core';
import {
  AlertTriangle,
  Check,
  FileText,
  Image as ImageIcon,
  ScanText,
  Sparkles,
  Upload,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { extractTextFromImage, extractTextFromPdf } from '../utils/structureReader';

interface StructureScannerPanelProps {
  onComplete: () => void;
}

/** More offered courses than this can't be one trimester's load, so the scan covers a whole programme */
const MAX_TRIMESTER_LOAD = 8;

export function StructureScannerPanel({ onComplete }: StructureScannerPanelProps) {
  const catalog = usePlannerStore((s) => s.catalog);
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const setSelectedCourses = usePlannerStore((s) => s.setSelectedCourses);
  const showToast = usePlannerStore((s) => s.showToast);

  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceNote, setSourceNote] = useState<string | null>(null);

  const [extraction, setExtraction] = useState<StructureExtractionResult | null>(null);
  const [activeSemester, setActiveSemester] = useState<string>('ALL');
  const [checkedCodes, setCheckedCodes] = useState<string[]>([]);
  const [replaceSelection, setReplaceSelection] = useState(true);

  const applyExtractedText = useCallback(
    (text: string, note: string) => {
      const res = extractCoursesFromStructureText(text, catalog);
      setRawText(text);
      setSourceNote(note);
      setExtraction(res);
      setActiveSemester('ALL');
      const offered = res.matches.filter((m) => m.offeredInCatalog).map((m) => m.code);
      setCheckedCodes(offered.length > MAX_TRIMESTER_LOAD ? [] : offered);
      if (res.matches.length === 0) {
        setError('No UTAR course codes (e.g. UCCD2044, MPU3123) detected. Try a clearer screenshot or paste the text directly.');
      } else {
        setError(null);
      }
    },
    [catalog]
  );

  const processFile = useCallback(
    async (file: File | Blob, filename = 'pasted-screenshot.png') => {
      setError(null);
      setBusy(true);
      setProgress({ pct: 5, label: `Reading ${filename}…` });

      try {
        const isPdf =
          (file instanceof File && file.name.toLowerCase().endsWith('.pdf')) ||
          file.type === 'application/pdf';

        if (isPdf && file instanceof File) {
          const { text, usedOcrFallback } = await extractTextFromPdf(file, (pct, label) =>
            setProgress({ pct, label })
          );
          applyExtractedText(
            text,
            usedOcrFallback ? `PDF via OCR (${file.name})` : `PDF Text (${file.name})`
          );
        } else {
          const text = await extractTextFromImage(file, (pct, label) =>
            setProgress({ pct, label })
          );
          applyExtractedText(text, `Screenshot OCR (${filename})`);
        }
      } catch (err) {
        setError(
          `Failed to scan ${filename}: ${err instanceof Error ? err.message : 'unknown error'}`
        );
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [applyExtractedText]
  );

  // Support Ctrl+V / Cmd+V screenshot paste anywhere while this panel is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void processFile(blob, 'clipboard-screenshot.png');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [processFile]);

  const needsTrimesterPick =
    extraction !== null &&
    activeSemester === 'ALL' &&
    checkedCodes.length === 0 &&
    extraction.matches.filter((m) => m.offeredInCatalog).length > MAX_TRIMESTER_LOAD;

  const visibleMatches = useMemo(() => {
    if (!extraction) return [];
    if (activeSemester === 'ALL') return extraction.matches;
    return extraction.matches.filter((m) => m.semesterHint === activeSemester);
  }, [extraction, activeSemester]);

  const handleSelectSemester = (sem: string) => {
    setActiveSemester(sem);
    if (!extraction) return;
    const targets =
      sem === 'ALL'
        ? extraction.matches
        : extraction.matches.filter((m) => m.semesterHint === sem);
    // "All" of a whole programme is never what a student registers for, so leave that unticked
    const offered = targets.filter((m) => m.offeredInCatalog).map((m) => m.code);
    setCheckedCodes(sem === 'ALL' && offered.length > MAX_TRIMESTER_LOAD ? [] : offered);
  };

  const toggleCode = (code: string) => {
    setCheckedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleApply = () => {
    const next = replaceSelection
      ? checkedCodes
      : Array.from(new Set([...selectedCourseCodes, ...checkedCodes]));
    setSelectedCourses(next);
    showToast(`Auto-selected ${checkedCodes.length} course(s) from Programme Structure`);
    onComplete();
  };

  return (
    <div className="space-y-3 text-xs">
      <p style={{ color: 'var(--text-secondary)' }}>
        Upload your <strong>UTAR Programme Structure PDF</strong>, drop a <strong>screenshot</strong>, or simply press{' '}
        <kbd className="px-1.5 py-0.5 rounded font-mono" style={{ background: 'var(--pill-bg)' }}>Ctrl + V</kbd> to paste a screenshot. Runs 100% on-device ($0).
      </p>

      {/* Dropzone + Paste target */}
      <label
        id="structure-dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f && !busy) void processFile(f, f.name);
        }}
        className="flex flex-col items-center justify-center gap-1.5 p-5 rounded-2xl border-2 border-dashed cursor-pointer transition-colors hover:bg-[var(--pill-bg)]"
        style={{ borderColor: 'var(--glass-hairline)' }}
      >
        <div className="flex items-center gap-2" style={{ color: 'var(--accent)' }}>
          <FileText className="w-5 h-5" />
          <ImageIcon className="w-5 h-5" />
          <Upload className="w-5 h-5" />
        </div>
        <span className="font-semibold">
          Drop PDF or Screenshot, Click to Browse, or Press Ctrl + V
        </span>
        <span style={{ color: 'var(--text-muted)' }}>
          PDF, PNG, JPG or WebP. Screenshots need internet the first time, to fetch the text reader.
        </span>
        <input
          id="input-structure-file"
          type="file"
          accept=".pdf,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ''; // lets the same file be picked again
            if (f && !busy) void processFile(f, f.name);
          }}
        />
      </label>

      {/* Progress Bar */}
      {busy && progress && (
        <div className="p-3 rounded-2xl space-y-1.5" style={{ background: 'var(--pill-bg)' }}>
          <div className="flex items-center justify-between font-semibold">
            <span>{progress.label}</span>
            <span className="font-mono tabular-nums">{progress.pct}%</span>
          </div>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--glass-hairline)' }}>
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${progress.pct}%`, background: 'var(--accent-fill)' }}
            />
          </div>
        </div>
      )}

      {/* Raw Text Paste Fallback */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Or paste Programme Structure text directly:
          </span>
          {sourceNote && (
            <span className="font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
              Source: {sourceNote}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <textarea
            id="textarea-structure-text"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={3}
            placeholder="e.g. Year 2 Trimester 1: UCCD2044 Object-Oriented Programming, UECS2053..."
            className="glass-input flex-1 rounded-2xl p-2.5 font-mono text-[11px]"
          />
          <button
            id="btn-scan-structure-text"
            type="button"
            disabled={!rawText.trim() || busy}
            onClick={() => applyExtractedText(rawText, 'Pasted Text')}
            className="px-3.5 py-2 rounded-2xl font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 self-end"
            style={{ background: 'var(--pill-bg)', color: 'var(--text-primary)' }}
          >
            <ScanText className="w-3.5 h-3.5" />
            <span>Extract</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      {/* Extraction Confirmation Checklist */}
      {extraction && extraction.matches.length > 0 && (
        <div
          id="structure-results-panel"
          className="p-3.5 rounded-2xl space-y-3"
          style={{ background: 'var(--pill-bg)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              Detected {extraction.matches.length} Course(s) · {checkedCodes.length} Selected
            </span>
            {extraction.semesterGroups.length > 0 && (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => handleSelectSemester('ALL')}
                  className="px-2.5 py-0.5 rounded-full font-semibold cursor-pointer"
                  style={
                    activeSemester === 'ALL'
                      ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                      : { background: 'var(--glass-bg)', color: 'var(--text-secondary)' }
                  }
                >
                  All
                </button>
                {extraction.semesterGroups.map((sem) => (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => handleSelectSemester(sem)}
                    className="px-2.5 py-0.5 rounded-full font-semibold cursor-pointer"
                    style={
                      activeSemester === sem
                        ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                        : { background: 'var(--glass-bg)', color: 'var(--text-secondary)' }
                    }
                  >
                    {sem}
                  </button>
                ))}
              </div>
            )}
          </div>

          {needsTrimesterPick && (
            <p id="structure-pick-trimester" className="font-semibold" style={{ color: 'var(--accent)' }}>
              This covers your whole programme.{' '}
              {extraction.semesterGroups.length > 0
                ? 'Tap your current trimester above, or tick courses below.'
                : "Tick only the courses you're taking this trimester."}
            </p>
          )}

          <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
            {visibleMatches.map((m) => {
              const checked = checkedCodes.includes(m.code);
              return (
                <button
                  key={m.code}
                  type="button"
                  disabled={!m.offeredInCatalog}
                  onClick={() => toggleCode(m.code)}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  style={{
                    background: 'var(--glass-bg)',
                    border: `1px solid ${checked ? 'var(--accent)' : 'var(--glass-hairline)'}`,
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center"
                      style={{
                        background: checked ? 'var(--accent-fill)' : 'transparent',
                        border: `1.5px solid ${checked ? 'var(--accent)' : 'var(--text-muted)'}`,
                        color: '#fff',
                      }}
                    >
                      {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {m.code}{' '}
                        {m.catalogCourse ? `— ${m.catalogCourse.name}` : ''}
                      </div>
                      <div className="text-[11px] flex flex-wrap gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        {m.semesterHint && <span>{m.semesterHint}</span>}
                        {m.repairedFrom && (
                          <span className="inline-flex items-center gap-0.5" style={{ color: 'var(--accent)' }}>
                            <Sparkles className="w-3 h-3" />
                            Auto-repaired from {m.repairedFrom}
                          </span>
                        )}
                        {m.isElectiveHint && (
                          <span style={{ color: 'var(--warning)' }}>· Elective choice</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {m.offeredInCatalog ? (
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                      style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                    >
                      Offered
                    </span>
                  ) : (
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                      style={{ background: 'var(--warning-bg)', color: 'var(--warning)' }}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      Not in catalog
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceSelection}
                onChange={(e) => setReplaceSelection(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span style={{ color: 'var(--text-secondary)' }}>Replace currently ticked courses</span>
            </label>

            <button
              id="btn-apply-structure-courses"
              type="button"
              disabled={checkedCodes.length === 0}
              onClick={handleApply}
              className="px-4 py-2 rounded-full font-semibold cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
            >
              Auto-Select {checkedCodes.length} Course{checkedCodes.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
