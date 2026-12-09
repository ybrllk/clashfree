import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  buildIcsQrUrl,
  buildShareUrl,
  generateBiddingChecklist,
  generateIcsCalendar,
} from '@clashfree/core';
import {
  Calendar,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Link2,
  QrCode,
  X,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import {
  downloadTimetablePng,
  renderTimetableToCanvas,
  type PngAspect,
} from '../utils/pngExporter';

interface ExportModalProps {
  onClose: () => void;
}

export function ExportModal({ onClose }: ExportModalProps) {
  const catalog = usePlannerStore((s) => s.catalog);
  const timetables = usePlannerStore((s) => s.timetables);
  const selectedPlanIndex = usePlannerStore((s) => s.selectedPlanIndex);
  const trimesterLabel = usePlannerStore((s) => s.trimesterLabel);
  const semesterStartDate = usePlannerStore((s) => s.semesterStartDate);
  const setSemesterStartDate = usePlannerStore((s) => s.setSemesterStartDate);
  const theme = usePlannerStore((s) => s.theme);
  const showToast = usePlannerStore((s) => s.showToast);

  const activeTT = timetables[selectedPlanIndex] ?? null;
  const allCodes = useMemo(() => catalog.map((c) => c.code), [catalog]);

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
    return qrMode === 'ics'
      ? buildIcsQrUrl(window.location.href, activeTT, semesterStartDate)
      : buildShareUrl(window.location.href, activeTT);
  }, [activeTT, qrMode, semesterStartDate]);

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
    void QRCode.toCanvas(qrCanvasRef.current, qrUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  }, [tab, qrUrl]);

  const handleDownloadIcs = () => {
    if (!activeTT) return;
    const ics = generateIcsCalendar(activeTT, semesterStartDate, `ClashFree ${trimesterLabel}`);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clashfree-plan-${selectedPlanIndex + 1}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded .ics calendar with exact week recurrence');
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
    const blob = new Blob([checklistText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clashfree-bidding-checklist.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded bidding checklist (.txt)');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(8px)' }}
      onClick={onClose}
    >
      <div
        id="export-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Export and Share Timetable"
        className="glass-modal w-full max-w-2xl rounded-[30px] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight">Export &amp; Share Timetable</h2>
          <button
            type="button"
            aria-label="Close export modal"
            onClick={onClose}
            className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
                { id: 'checklist' as const, label: 'Bidding Checklist', icon: FileText },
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
                      ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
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
                            ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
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
                            ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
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
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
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
                  Exports an RFC 5545 <code className="font-mono">.ics</code> calendar file compatible with{' '}
                  <strong>Apple Calendar</strong>, <strong>Google Calendar</strong>, and <strong>Outlook</strong>.
                  Every class uses exact per-week <code className="font-mono">RDATE</code> timestamps so odd/even weeks and half-semester modules land on the exact right dates.
                </p>

                <label className="block p-3.5 rounded-2xl space-y-1.5" style={{ background: 'var(--pill-bg)' }}>
                  <span className="font-bold">Semester Week 1 Monday Date</span>
                  <input
                    id="input-semester-start"
                    type="date"
                    value={semesterStartDate}
                    onChange={(e) => setSemesterStartDate(e.target.value)}
                    className="glass-input w-full sm:w-64 px-3 py-2 rounded-xl block"
                  />
                </label>

                <div className="flex justify-end">
                  <button
                    id="btn-download-ics"
                    type="button"
                    onClick={handleDownloadIcs}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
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
                          ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Scan to Add .ics on Phone
                    </button>
                    <button
                      id="qr-mode-friend"
                      type="button"
                      onClick={() => setQrMode('friend')}
                      className="px-3 py-1 rounded-full font-semibold cursor-pointer"
                      style={
                        qrMode === 'friend'
                          ? { background: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      Friend Overlay QR
                    </button>
                  </div>

                  <span
                    className="px-2.5 py-1 rounded-full font-mono text-[11px]"
                    style={{ background: 'var(--pill-bg)', color: 'var(--text-secondary)' }}
                  >
                    {qrUrl.length} chars · Easy scan
                  </span>
                </div>

                {qrMode === 'ics' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl" style={{ background: 'var(--pill-bg)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Week 1 Monday for calendar dates:
                    </span>
                    <input
                      type="date"
                      value={semesterStartDate}
                      onChange={(e) => setSemesterStartDate(e.target.value)}
                      className="glass-input px-2.5 py-1 rounded-lg"
                    />
                  </div>
                )}

                <div className="flex flex-col items-center gap-2.5 py-2">
                  <div
                    className="p-4 rounded-3xl shadow-sm inline-flex flex-col items-center gap-2"
                    style={{ background: '#ffffff', border: '1px solid rgba(15, 23, 42, 0.08)' }}
                  >
                    <canvas ref={qrCanvasRef} id="clashfree-qr-canvas" className="block" />
                    <span className="text-[11px] font-semibold" style={{ color: '#475569' }}>
                      {qrMode === 'ics'
                        ? `Scan with Phone Camera → Add .ics (W1: ${semesterStartDate})`
                        : 'Scan with Friend’s Phone → Overlay on ClashFree'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    id="btn-copy-qr-url"
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(qrUrl).catch(() => {});
                      showToast('Copied QR target URL!');
                    }}
                    className="glass-pill px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                      const a = document.createElement('a');
                      a.href = canvas.toDataURL('image/png');
                      a.download = `clashfree-qr-${qrMode}-plan-${selectedPlanIndex + 1}.png`;
                      a.click();
                      showToast('Downloaded QR code PNG');
                    }}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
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
                      navigator.clipboard?.writeText(checklistText).catch(() => {});
                      showToast('Copied bidding checklist to clipboard');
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
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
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
                  Your timetable is compressed directly into the link below (no server needed). Send it on WhatsApp or Discord—when friends open it, your schedule overlays directly onto their ClashFree grid.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="glass-input flex-1 px-3 py-2 rounded-full font-mono text-[11px]"
                  />
                  <button
                    id="btn-copy-export-url"
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      showToast('Copied shareable link!');
                    }}
                    className="px-4 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
