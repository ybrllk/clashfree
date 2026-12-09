import { generateIcsCalendar } from '@clashfree/core';
import { Calendar, Download, Users, X } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

export function QrCalendarLandingModal() {
  const pending = usePlannerStore((s) => s.pendingQrCalendar);
  const setPendingQrCalendar = usePlannerStore((s) => s.setPendingQrCalendar);
  const addFriend = usePlannerStore((s) => s.addFriend);
  const showToast = usePlannerStore((s) => s.showToast);

  if (!pending) return null;

  const { friend, startDate } = pending;

  const triggerDownload = () => {
    const ics = generateIcsCalendar(friend, startDate, `ClashFree · ${friend.name}`);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clashfree-timetable.ics';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloading .ics — tap Open to add events to your Calendar!');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.38)', backdropFilter: 'blur(10px)' }}
      onClick={() => setPendingQrCalendar(null)}
    >
      <div
        id="qr-calendar-landing-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Scan-to-Calendar Import"
        className="glass-modal w-full max-w-md rounded-[30px] p-5 space-y-4 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Add Timetable to Calendar</h2>
              <div style={{ color: 'var(--text-secondary)' }}>
                {friend.slots.length} classes · Week 1 starts {startDate}
              </div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close calendar import"
            onClick={() => setPendingQrCalendar(null)}
            className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p style={{ color: 'var(--text-secondary)' }}>
          Tap below to download the <code className="font-mono">.ics</code> file and import all classes (with exact odd/even weeks) straight into <strong>Apple Calendar</strong>, <strong>Google Calendar</strong>, or <strong>Outlook</strong>.
        </p>

        <div className="space-y-2">
          <button
            id="btn-qr-download-ics"
            type="button"
            onClick={triggerDownload}
            className="w-full py-2.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Download className="w-4 h-4" />
            <span>Download &amp; Add to Calendar (.ics)</span>
          </button>

          <button
            id="btn-qr-add-friend"
            type="button"
            onClick={() => {
              addFriend(friend);
              setPendingQrCalendar(null);
              showToast(`Added ${friend.name}'s schedule to Friend Overlay`);
            }}
            className="glass-pill w-full py-2 rounded-full font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Overlay on My ClashFree Grid Instead</span>
          </button>
        </div>
      </div>
    </div>
  );
}
