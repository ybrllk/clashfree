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
      <ol className="list-decimal pl-4 space-y-2">
        <li>
          <a
            id="link-open-unitreg"
            href={UNITREG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold underline inline-flex items-center gap-1"
            style={{ color: 'var(--accent)' }}
          >
            Open UTAR UnitReg <ExternalLink className="w-3 h-3" />
          </a>
          , log in there, and go to <strong>Course Timetable Preview</strong>.
        </li>
        <li>
          {IS_TOUCH ? (
            <>
              On that page, press and hold any word, tap <strong>Select all</strong>, then <strong>Copy</strong>.
            </>
          ) : (
            <>
              On that page, press <Key>{`${MOD} + A`}</Key> then <Key>{`${MOD} + C`}</Key> to copy everything.
            </>
          )}
        </li>
        <li>
          {IS_TOUCH ? (
            <>
              Come back here, press and hold the box below, and tap <strong>Paste</strong>.
            </>
          ) : (
            <>
              Come back here and press <Key>{`${MOD} + V`}</Key>.
            </>
          )}{' '}
          If UnitReg shows more than one page, do the same for each page.
        </li>
      </ol>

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
          <span>{pages.length > 0 ? 'Paste the next page here' : 'Paste here'}</span>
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
              {courseCount} course{courseCount === 1 ? '' : 's'} from {pages.length} page{pages.length === 1 ? '' : 's'}
            </div>
            <p>
              {notice?.ok && `${notice.text} `}
              {pagesLeft > 0
                ? `UnitReg shows ${summary.totalPages} pages, so ${pagesLeft} more to copy.`
                : summary.totalPages > 1
                  ? "That's every page UnitReg lists here."
                  : 'If UnitReg has another page, paste it too.'}
            </p>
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
                Also keep the {loadedCourseCount} course{loadedCourseCount === 1 ? '' : 's'} loaded earlier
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
            Use {courseCount === 1 ? 'This Course' : `These ${courseCount} Courses`}
          </button>
        </div>
      )}

      <p style={{ color: 'var(--text-muted)' }}>Your copy is read on this device only and is never uploaded.</p>
    </div>
  );
}
