import {
  AlertTriangle,
  CalendarDays,
  Columns3,
  Download,
  Moon,
  Sun,
  Upload,
  Users,
} from 'lucide-react';
import { usePlannerStore, type ActiveTab } from '../store/usePlannerStore';

interface TopBarProps {
  onOpenImport: () => void;
  onOpenFriends: () => void;
  onOpenExport: () => void;
}

const NAV_TABS: Array<{ id: ActiveTab; label: string; icon: typeof CalendarDays }> = [
  { id: 'planner', label: 'Planner', icon: CalendarDays },
  { id: 'compare', label: 'Plan A · B · C', icon: Columns3 },
  { id: 'panic', label: 'Panic Mode', icon: AlertTriangle },
];

export function TopBar({ onOpenImport, onOpenFriends, onOpenExport }: TopBarProps) {
  const activeTab = usePlannerStore((s) => s.activeTab);
  const setActiveTab = usePlannerStore((s) => s.setActiveTab);
  const trimesterLabel = usePlannerStore((s) => s.trimesterLabel);
  const theme = usePlannerStore((s) => s.theme);
  const toggleTheme = usePlannerStore((s) => s.toggleTheme);
  const friends = usePlannerStore((s) => s.friends);
  const savedPlans = usePlannerStore((s) => s.savedPlans);
  const fullSlots = usePlannerStore((s) => s.fullSlots);
  const stats = usePlannerStore((s) => s.stats);
  const extensionDetected = usePlannerStore((s) => s.extensionDetected);
  const lastExtensionSyncAt = usePlannerStore((s) => s.lastExtensionSyncAt);
  const showToast = usePlannerStore((s) => s.showToast);

  const savedCount = Object.keys(savedPlans).length;
  const visibleFriendCount = friends.filter((f) => f.visible).length;

  const triggerUnitRegSync = () => {
    window.postMessage({ type: 'CLASHFREE_REQUEST_UNITREG_SYNC' }, window.location.origin);
    showToast('Opening UTAR UnitReg — log in to auto-sync offered courses');
  };

  return (
    <header className="glass-island rounded-[28px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      {/* Brand & Context */}
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0 shadow-sm"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          CF
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold tracking-tight leading-tight truncate">ClashFree</h1>
            {lastExtensionSyncAt && (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                style={{ background: 'var(--success-bg)', color: 'var(--success)' }}
                title={`Verified against UTAR UnitReg at ${new Date(lastExtensionSyncAt).toLocaleString()}`}
              >
                UnitReg Verified
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span className="truncate">{trimesterLabel}</span>
            {stats && (
              <span className="hidden sm:inline font-mono tabular-nums opacity-75">
                · {stats.solveMs.toFixed(1)} ms
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Liquid Glass Segmented View Switcher */}
      <nav
        aria-label="Primary workspace views"
        className="glass-pill p-1 rounded-full inline-flex items-center gap-1 overflow-x-auto max-w-full"
      >
        {NAV_TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              id={`nav-tab-${id}`}
              type="button"
              onClick={() => setActiveTab(id)}
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
              style={
                active
                  ? {
                      background: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      boxShadow: '0 4px 12px color-mix(in srgb, var(--accent) 32%, transparent)',
                    }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
              {id === 'compare' && savedCount > 0 && (
                <span
                  className="px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums"
                  style={{
                    background: active ? 'rgba(255,255,255,0.25)' : 'var(--glass-hairline)',
                  }}
                >
                  {savedCount}
                </span>
              )}
              {id === 'panic' && fullSlots.length > 0 && (
                <span
                  className="px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums"
                  style={{
                    background: active ? 'rgba(255,255,255,0.25)' : 'var(--danger-bg)',
                    color: active ? '#fff' : 'var(--danger)',
                  }}
                >
                  {fullSlots.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Right Utility Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        {extensionDetected && (
          <button
            id="btn-topbar-unitreg-sync"
            type="button"
            onClick={triggerUnitRegSync}
            className="px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <span>Sync UnitReg</span>
          </button>
        )}

        <button
          id="btn-open-import"
          type="button"
          onClick={onOpenImport}
          className="glass-pill px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Import</span>
        </button>

        <button
          id="btn-open-friends"
          type="button"
          onClick={onOpenFriends}
          className="glass-pill px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Users className="w-3.5 h-3.5" />
          <span>Friends</span>
          {visibleFriendCount > 0 && (
            <span
              className="px-1.5 rounded-full text-[11px] font-bold tabular-nums"
              style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              {visibleFriendCount}
            </span>
          )}
        </button>

        <button
          id="btn-open-export"
          type="button"
          onClick={onOpenExport}
          className="px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-opacity hover:opacity-90"
          style={{ background: 'var(--text-primary)', color: theme === 'dark' ? '#0F172A' : '#FFFFFF' }}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>

        <button
          id="btn-toggle-theme"
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle light and dark theme"
          className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
