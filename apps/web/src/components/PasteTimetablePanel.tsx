import { useEffect, useRef, useState } from 'react';
import type { Course } from '@clashfree/core';
import { CheckCircle2, ClipboardPaste, ExternalLink } from 'lucide-react';
import { addPastedPage, summarizePastedPages, type PastedClipboard, type PasteRejection } from '../utils/timetablePaste';

const UNITREG_URL = 'https://unitreg.utar.edu.my/portal/courseRegStu/login.jsp';
const IS_TOUCH = window.matchMedia('(hover: none)').matches;
const MOD = /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';

const REJECTIONS: Record<PasteRejection, string> = {
  empty: 'Nothing to read in that paste. Copy the UnitReg page first, then paste here.',
  'text-only':
    'Only the words came through, not the timetable. Copy straight from the UnitReg page in your browser, not from a PDF, a chat or a notes app.',
  'not-timetable':
    "That doesn't look like the timetable. Open Course Timetable Preview on UnitReg, click an empty part of the page, then select all and copy again.",
};

interface PasteTimetablePanelProps {
  /** Courses already loaded from UTAR; 0 hides the choice to keep them */
  loadedCourseCount: number;
  onImport: (courses: Course[], replaceExisting: boolean) => void;
}

function Key({ children }: { children: string }) {
  return (
    <kbd className="px-1.5 py-0.5 rounded-md font-mono font-semibold text-[11px]" style={{ background: 'var(--pill-bg)' }}>
      {children}
    </kbd>
  );
}

/** Copy the UnitReg page, paste it here. Nothing to install, works in any browser. */
export function PasteTimetablePanel({ loadedCourseCount, onImport }: PasteTimetablePanelProps) {
  const [pages, setPages] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [keepExisting, setKeepExisting] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const summary = summarizePastedPages(pages);
  const courseCount = summary.courses.length;
  const pagesLeft = summary.totalPages - pages.length;

  const accept = (clip: PastedClipboard): void => {
    const res = addPastedPage(pages, clip);
    if (res.status === 'rejected') {
      setNotice({ ok: false, text: REJECTIONS[res.reason] });
      return;
    }
    setPages(res.pages);
    setNotice({
      ok: true,
      text: res.status === 'replaced' ? 'You already added that page, so it was updated.' : `Page ${res.pages.length} added.`,
    });
  };
  const acceptRef = useRef(accept);
  useEffect(() => {
    acceptRef.current = accept;
  });

  useEffect(() => {
    // On phones, focusing would open the keyboard over the instructions
    if (!IS_TOUCH) boxRef.current?.focus();
    // Pasting works wherever the focus is, so a missed click on the box doesn't matter
    const onPaste = (e: ClipboardEvent): void => {
      e.preventDefault();
      acceptRef.current({
        html: e.clipboardData?.getData('text/html') ?? '',
        text: e.clipboardData?.getData('text/plain') ?? '',
      });
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="px-3 py-2 rounded-xl font-medium" style={{ background: 'var(--pill-bg)' }}>
          <span className="font-bold" style={{ color: 'var(--accent)' }}>1.</span>{' '}
          <a
            id="link-open-unitreg"
            href={UNITREG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline inline-flex items-center gap-1"
            style={{ color: 'var(--accent)' }}
          >
            UnitReg <ExternalLink className="w-3 h-3" />
          </a>{' '}
          → Timetable Preview
        </div>
        <div className="px-3 py-2 rounded-xl font-medium" style={{ background: 'var(--pill-bg)' }}>
          <span className="font-bold" style={{ color: 'var(--accent)' }}>2.</span>{' '}
          {IS_TOUCH ? (
            <>Select All &amp; Copy</>
          ) : (
            <>
              <Key>{`${MOD} + A`}</Key> then <Key>{`${MOD} + C`}</Key>
            </>
          )}
        </div>
        <div className="px-3 py-2 rounded-xl font-medium" style={{ background: 'var(--pill-bg)' }}>
          <span className="font-bold" style={{ color: 'var(--accent)' }}>3.</span>{' '}
          {IS_TOUCH ? <>Paste each page below</> : <><Key>{`${MOD} + V`}</Key> each page</>}
        </div>
      </div>

      <div className="relative">
        <textarea
          ref={boxRef}
          id="textarea-paste-timetable"
          data-autofocus={IS_TOUCH ? undefined : ''}
          aria-label="Paste the copied UnitReg page here"
          value=""
          // Some phone keyboards insert the clipboard as typing instead of a paste
          onChange={(e) => {
            if (e.target.value.trim().length > 1) accept({ html: '', text: e.target.value });
          }}
          rows={3}
          className="glass-input w-full rounded-2xl p-3 resize-none"
        />
        <div
          className="absolute inset-0 flex items-center justify-center gap-2 font-semibold pointer-events-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ClipboardPaste className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          <span>{pages.length > 0 ? 'Paste next page' : 'Paste UnitReg page here'}</span>
        </div>
      </div>

      <div role="status" className="space-y-3">
        {notice && !notice.ok && (
          <div id="paste-error" className="p-3 rounded-2xl font-medium" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
            {notice.text}
          </div>
        )}

        {pages.length > 0 && (
          <div id="paste-summary" className="p-3 rounded-2xl space-y-1" style={{ background: 'var(--success-bg)' }}>
            <div className="font-bold inline-flex items-center gap-1.5" style={{ color: 'var(--success)' }}>
              <CheckCircle2 className="w-4 h-4" />
              {courseCount} course{courseCount === 1 ? '' : 's'} · {pages.length}/{Math.max(pages.length, summary.totalPages)} page{Math.max(pages.length, summary.totalPages) === 1 ? '' : 's'}
            </div>
            {pagesLeft > 0 && (
              <p>{pagesLeft} more page{pagesLeft === 1 ? '' : 's'} to paste</p>
            )}
          </div>
        )}
      </div>

      {summary.warnings.length > 0 && (
        <div id="paste-warnings" className="p-3 rounded-2xl space-y-1.5" style={{ background: 'var(--warning-bg)' }}>
          <div className="font-bold" style={{ color: 'var(--warning)' }}>
            Check {summary.warnings.length === 1 ? 'this' : `these ${summary.warnings.length}`} on UnitReg:
          </div>
          <ul className="list-disc pl-4 max-h-24 overflow-y-auto">
            {summary.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {pages.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {loadedCourseCount > 0 ? (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                id="input-paste-keep"
                type="checkbox"
                checked={keepExisting}
                onChange={(e) => setKeepExisting(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span style={{ color: 'var(--text-secondary)' }}>
                Keep {loadedCourseCount} loaded course{loadedCourseCount === 1 ? '' : 's'}
              </span>
            </label>
          ) : (
            <span />
          )}
          <button
            id="btn-paste-import"
            type="button"
            onClick={() => onImport(summary.courses, !keepExisting)}
            className="px-4 py-2 rounded-full font-semibold cursor-pointer"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            Import {courseCount} Course{courseCount === 1 ? '' : 's'}
          </button>
        </div>
      )}
    </div>
  );
}
