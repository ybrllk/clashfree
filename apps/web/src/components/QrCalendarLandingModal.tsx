import { Calendar, Download, Users } from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';
import { downloadScheduleIcs } from '../utils/calendarExport';
import { ModalShell } from './ModalShell';

export function QrCalendarLandingModal() {
  const pending = usePlannerStore((s) => s.pendingQrCalendar);
  const setPendingQrCalendar = usePlannerStore((s) => s.setPendingQrCalendar);
  const addFriend = usePlannerStore((s) => s.addFriend);
  const showToast = usePlannerStore((s) => s.showToast);

  if (!pending) return null;

  const { friend, startDate, skipHolidays } = pending;
  const close = () => setPendingQrCalendar(null);

  const triggerDownload = () => {
    try {
      downloadScheduleIcs(friend, startDate, skipHolidays, `ClashFree · ${friend.name}`, 'clashfree-timetable.ics');
      showToast('Downloading. Open the file to add your classes to your calendar');
    } catch {
      showToast('This QR code has an invalid start date. Ask for a new one');
    }
  };

  return (
    <ModalShell
      id="qr-calendar-landing-modal"
      label="Scan-to-Calendar Import"
      widthClass="max-w-md text-xs"
      onClose={close}
      title={
        <div className="flex items-center gap-2">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight">Add Timetable to Calendar</h2>
            <div style={{ color: 'var(--text-secondary)' }}>
              {friend.slots.length} classes · Week 1 starts {startDate}
              {skipHolidays && ' · public holidays skipped'}
            </div>
          </div>
        </div>
      }
    >
        <p style={{ color: 'var(--text-secondary)' }}>
          Tap below to download the <code className="font-mono">.ics</code> file and import all classes (with exact odd/even weeks) straight into <strong>Apple Calendar</strong>, <strong>Google Calendar</strong>, or <strong>Outlook</strong>.
        </p>

        <div className="space-y-2">
          <button
            id="btn-qr-download-ics"
            type="button"
            onClick={triggerDownload}
            className="w-full py-2.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
          >
            <Download className="w-4 h-4" />
            <span>Download &amp; Add to Calendar (.ics)</span>
          </button>

          <button
            id="btn-qr-add-friend"
            type="button"
            onClick={() => {
              addFriend(friend);
              close();
              showToast(`Added ${friend.name}'s schedule to Friend Overlay`);
            }}
            className="glass-pill w-full py-2 rounded-full font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Overlay on My ClashFree Grid Instead</span>
          </button>
        </div>
    </ModalShell>
  );
}
