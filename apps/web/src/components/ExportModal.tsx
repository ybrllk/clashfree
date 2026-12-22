import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildIcsQrUrl,
  buildShareUrl,
  generateBiddingChecklist,
  toWeekMonday,
} from '@clashfree/core';
import {
  Calendar,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Link2,
  QrCode,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { copyToClipboard, downloadBlob, downloadText } from '../utils/browser';
import { downloadScheduleIcs } from '../utils/calendarExport';
import {
  downloadTimetablePng,
  renderTimetableToCanvas,
  type PngAspect,
} from '../utils/pngExporter';
import { CalendarDateOptions } from './CalendarDateOptions';
import { ModalShell } from './ModalShell';

interface ExportModalProps {
  onClose: () => void;
}

export function ExportModal({ onClose }: ExportModalProps) {
  const allCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const trimesterLabel = usePlannerStore((s) => s.trimesterLabel);
  const semesterStartDate = usePlannerStore((s) => s.semesterStartDate);
  const skipHolidays = usePlannerStore((s) => s.skipHolidays);
  const theme = usePlannerStore((s) => s.theme);
  const showToast = usePlannerStore((s) => s.showToast);

  const activeTT = timetables[selectedPlanIndex] ?? null;
  const week1Monday = toWeekMonday(semesterStartDate);

  const [tab, setTab] = useState<'png' | 'ics' | 'qr' | 'checklist' | 'share'>('png');
  const [pngAspect, setPngAspect] = useState<PngAspect>('16:9');
  const [pngTheme, setPngTheme] = useState<'light' | 'dark'>(theme);
  const [qrMode, setQrMode] = useState<'ics' | 'friend'>('ics');
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const checklistText = useMemo(
    () => (activeTT ? generateBiddingChecklist(activeTT, `ClashFree · ${trimesterLabel}`) : ''),
    [activeTT, trimesterLabel]
  );

  const shareUrl = useMemo(
    () => (activeTT ? buildShareUrl(window.location.href, activeTT) : ''),
    [activeTT]
  );

  const qrUrl = useMemo(() => {
    if (!activeTT) return '';
    if (qrMode === 'friend') return buildShareUrl(window.location.href, activeTT);
    return week1Monday ? buildIcsQrUrl(window.location.href, activeTT, week1Monday, undefined, skipHolidays) : '';
  }, [activeTT, qrMode, week1Monday, skipHolidays]);

  // Live render PNG preview whenever PNG options change
  useEffect(() => {
    if (tab !== 'png' || !activeTT || !previewCanvasRef.current) return;
    renderTimetableToCanvas(previewCanvasRef.current, {
      timetable: activeTT,
      allCourseCodes: allCodes,
      aspect: pngAspect,
      theme: pngTheme,
      title: `ClashFree · Plan #${selectedPlanIndex + 1}`,
      subtitle: `${trimesterLabel} · ${activeTT.score.physicalDayCount} Campus Days · ${activeTT.score.totalGapMinutes}m Gaps`,
    });
  }, [tab, activeTT, allCodes, pngAspect, pngTheme, selectedPlanIndex, trimesterLabel]);

  // Live render QR code canvas
  useEffect(() => {
    if (tab !== 'qr' || !qrUrl || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, qrUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).catch(() => showToast('This timetable is too long for a QR code. Use Copy Link instead'));
  }, [tab, qrUrl, showToast]);

  const copy = async (text: string, what: string) => {
    const ok = await copyToClipboard(text);
    showToast(ok ? `Copied ${what}` : "Couldn't copy. Select the text and copy it yourself");
  };

  const handleDownloadIcs = () => {
    if (!activeTT) return;
    downloadScheduleIcs(
      activeTT,
      semesterStartDate,
      skipHolidays,
      `ClashFree ${trimesterLabel}`,
      `clashfree-plan-${selectedPlanIndex + 1}.ics`
    );
    showToast('Downloaded. Open the .ics file to add your classes');
  };

  const handleDownloadPng = () => {
    if (!activeTT) return;
    downloadTimetablePng(
      {
        timetable: activeTT,
        allCourseCodes: allCodes,
        aspect: pngAspect,
        theme: pngTheme,
        title: `ClashFree · Plan #${selectedPlanIndex + 1}`,
        subtitle: `${trimesterLabel} · ${activeTT.score.physicalDayCount} Campus Days · ${activeTT.score.totalGapMinutes}m Gaps`,
      },
      `clashfree-plan-${selectedPlanIndex + 1}-${pngAspect.replace(':', 'x')}-${pngTheme}.png`
    );
    showToast(`Exported ${pngAspect} ${pngTheme} PNG wallpaper`);
  };

  const handleDownloadChecklist = () => {
    if (!checklistText) return;
    downloadText(checklistText, 'clashfree-registration-checklist.txt', 'text/plain');
    showToast('Downloaded your registration checklist');
  };

  return (
    <ModalShell id="export-modal" label="Export and Share Timetable" title="Export &amp; Share Timetable" onClose={onClose}>
        {!activeTT ? (
          <p className="text-xs py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
            No valid timetable is currently active. Adjust your courses or constraints first.
          </p>
        ) : (
          <>
            <div className="glass-pill p-1 rounded-full inline-flex items-center gap-1 flex-wrap">
              {[
                { id: 'png' as const, label: 'PNG Wallpaper', icon: ImageIcon },
                { id: 'ics' as const, label: 'Calendar (.ics)', icon: Calendar },
                { id: 'qr' as const, label: 'QR Code', icon: QrCode },
                { id: 'checklist' as const, label: 'Checklist', icon: FileText },
                { id: 'share' as const, label: 'Share URL', icon: Link2 },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  id={`export-tab-${id}`}
                  type="button"
                  onClick={() => setTab(id)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={
                    tab === id
                      ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* PNG WALLPAPER */}
            {tab === 'png' && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(['16:9', '9:16'] as PngAspect[]).map((asp) => (
                      <button
                        key={asp}
                        id={`png-aspect-${asp.replace(':', 'x')}`}
                        type="button"
                        onClick={() => setPngAspect(asp)}
                        className="px-3 py-1.5 rounded-full font-semibold cursor-pointer"
                        style={
                          pngAspect === asp
                            ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                            : { background: 'var(--pill-bg)', color: 'var(--text-secondary)' }
                        }
                      >
                        {asp === '16:9' ? 'Desktop (16:9)' : 'Phone Lockscreen (9:16)'}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['light', 'dark'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPngTheme(m)}
                        className="px-3 py-1.5 rounded-full font-semibold capitalize cursor-pointer"
                        style={
                          pngTheme === m
                            ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                            : { background: 'var(--pill-bg)', color: 'var(--text-secondary)' }
                        }
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="rounded-2xl p-3 flex items-center justify-center overflow-hidden"
                  style={{ background: 'var(--pill-bg)' }}
                >
                  <canvas
                    ref={previewCanvasRef}
                    className="rounded-xl shadow-md max-h-[320px] w-auto max-w-full"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    id="btn-download-png"
                    type="button"
                    onClick={handleDownloadPng}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Hi-Res PNG</span>
                  </button>
                </div>
              </div>
            )}

            {/* ICS CALENDAR */}
            {tab === 'ics' && (
              <div className="space-y-3 text-xs">
                <p style={{ color: 'var(--text-secondary)' }}>
                  Works with <strong>Google Calendar</strong>, <strong>Apple Calendar</strong> and <strong>Outlook</strong>.
                  Odd/even weeks and half-trimester classes land on the right dates.
                </p>

                <CalendarDateOptions timetable={activeTT} />

                <div className="flex justify-end">
                  <button
                    id="btn-download-ics"
                    type="button"
                    onClick={handleDownloadIcs}
                    disabled={!week1Monday}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .ics File</span>
                  </button>
                </div>
              </div>
            )}

            {/* QR CODE */}
            {tab === 'qr' && (
              <div className="space-y-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="glass-pill p-1 rounded-full inline-flex items-center gap-1">
                    <button
                      id="qr-mode-ics"
                      type="button"
                      onClick={() => setQrMode('ics')}
                      className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                      style={
                        qrMode === 'ics'
                          ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Add to my phone
                    </button>
                    <button
                      id="qr-mode-friend"
                      type="button"
                      onClick={() => setQrMode('friend')}
                      className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                      style={
                        qrMode === 'friend'
                          ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Share with a friend
                    </button>
                  </div>

                </div>

                {qrMode === 'ics' && <CalendarDateOptions timetable={activeTT} />}

                <div className={`flex flex-col items-center gap-2.5 py-2 ${qrUrl ? '' : 'hidden'}`}>
                  <div
                    className="p-4 rounded-3xl shadow-sm inline-flex flex-col items-center gap-2"
                    style={{ background: '#ffffff', border: '1px solid rgba(15, 23, 42, 0.08)' }}
                  >
                    <canvas ref={qrCanvasRef} id="clashfree-qr-canvas" className="block" />
                    <span className="text-[11px] font-semibold" style={{ color: '#475569' }}>
                      {qrMode === 'ics'
                        ? `Scan with your phone to add your classes (Week 1: ${week1Monday})`
                        : 'Your friend scans this to see your classes on their timetable'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    id="btn-copy-qr-url"
                    type="button"
                    onClick={() => {
                      void copy(qrUrl, 'the link');
                    }}
                    disabled={!qrUrl}
                    className="glass-pill px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </button>
                  <button
                    id="btn-download-qr"
                    type="button"
                    onClick={() => {
                      const canvas = qrCanvasRef.current;
                      if (!canvas) return;
                      canvas.toBlob((blob) => {
                        if (!blob) return;
                        downloadBlob(blob, `clashfree-qr-${qrMode}-plan-${selectedPlanIndex + 1}.png`);
                        showToast('Downloaded the QR code');
                      }, 'image/png');
                    }}
                    disabled={!qrUrl}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR (.png)</span>
                  </button>
                </div>
              </div>
            )}

            {/* BIDDING CHECKLIST */}
            {tab === 'checklist' && (
              <div className="space-y-3 text-xs">
                <pre
                  role="region"
                  aria-label="Registration checklist"
                  tabIndex={0}
                  className="p-3.5 rounded-2xl font-mono text-[11px] overflow-x-auto max-h-[280px] whitespace-pre-wrap"
                  style={{ background: 'var(--pill-bg)', color: 'var(--text-primary)' }}
                >
                  {checklistText}
                </pre>
                <div className="flex justify-end gap-2">
                  <button
                    id="btn-copy-checklist"
                    type="button"
                    onClick={() => {
                      void copy(checklistText, 'your checklist');
                    }}
                    className="glass-pill px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Text</span>
                  </button>
                  <button
                    id="btn-download-checklist"
                    type="button"
                    onClick={handleDownloadChecklist}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .txt</span>
                  </button>
                </div>
              </div>
            )}

            {/* SHARE URL */}
            {tab === 'share' && (
              <div className="space-y-3 text-xs">
                <p style={{ color: 'var(--text-secondary)' }}>
                  Your whole timetable is inside this link, and nothing is uploaded. When a friend opens it, your classes appear on their timetable.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    aria-label="My share link"
                    value={shareUrl}
                    className="glass-input flex-1 px-3 py-2 rounded-full font-mono text-[11px]"
                  />
                  <button
                    id="btn-copy-export-url"
                    type="button"
                    onClick={() => {
                      void copy(shareUrl, 'your share link');
                    }}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
    </ModalShell>
  );
}
