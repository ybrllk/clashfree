import { useEffect, useState } from 'react';
import { ComparePlansView } from './components/ComparePlansView';
import { CourseSidebar } from './components/CourseSidebar';
import { ExportModal } from './components/ExportModal';
import { FriendModal } from './components/FriendModal';
import { DemoNotice } from './components/DemoNotice';
import { ImportModal, type ImportModalTab } from './components/ImportModal';
import { MobileTimetableJump } from './components/MobileTimetableJump';
import { PanicModeView } from './components/PanicModeView';
import { QrCalendarLandingModal } from './components/QrCalendarLandingModal';
import { TimetableGrid } from './components/TimetableGrid';
import { TopBar } from './components/TopBar';
import { useSolverWorker } from './hooks/useSolverWorker';
import { usePlannerStore } from './store/usePlannerStore';

export function App() {
  useSolverWorker();

  const theme = usePlannerStore((s) => s.theme);
  const activeTab = usePlannerStore((s) => s.activeTab);
  const toastMessage = usePlannerStore((s) => s.toastMessage);
  const clearToast = usePlannerStore((s) => s.clearToast);

  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    tab: ImportModalTab;
  }>({ open: false, tab: 'paste' });
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Auto-dismiss toasts
  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(clearToast, Math.max(3200, toastMessage.length * 70));
    return () => clearTimeout(timer);
  }, [toastMessage, clearToast]);

  return (
    <div className="min-h-screen px-3 sm:px-5 py-4">
      <div className="max-w-[1440px] mx-auto space-y-4">
        <TopBar
          onOpenImport={() => setImportModalState({ open: true, tab: 'paste' })}
          onOpenFriends={() => setFriendsOpen(true)}
          onOpenExport={() => setExportOpen(true)}
        />

        <DemoNotice onOpenImport={() => setImportModalState({ open: true, tab: 'paste' })} />

        <main>
          {activeTab === 'planner' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-3">
                <CourseSidebar
                  onOpenManualBuilder={() => setImportModalState({ open: true, tab: 'manual' })}
                  onOpenStructureScanner={() => setImportModalState({ open: true, tab: 'structure' })}
                />
              </div>
              <div id="timetable-panel" className="lg:col-span-9 min-w-0 scroll-mt-3">
                <TimetableGrid onOpenImport={() => setImportModalState({ open: true, tab: 'paste' })} />
              </div>
              <MobileTimetableJump targetId="timetable-panel" />
            </div>
          )}

          {activeTab === 'compare' && <ComparePlansView />}

          {activeTab === 'panic' && <PanicModeView />}
        </main>
      </div>

      {/* Modals */}
      {importModalState.open && (
        <ImportModal
          initialTab={importModalState.tab}
          onClose={() => setImportModalState((s) => ({ ...s, open: false }))}
        />
      )}
      {friendsOpen && <FriendModal onClose={() => setFriendsOpen(false)} />}
      {exportOpen && <ExportModal onClose={() => setExportOpen(false)} />}
      <QrCalendarLandingModal />

      {/* Floating Liquid Glass Toast */}
      {toastMessage && (
        <div
          id="clashfree-toast"
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] glass-modal px-4 py-2 rounded-3xl text-xs font-semibold shadow-lg w-max max-w-[calc(100vw-2rem)] text-center"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
