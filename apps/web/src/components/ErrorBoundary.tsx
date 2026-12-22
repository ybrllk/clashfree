import { Component, type ReactNode } from 'react';
import { downloadText } from '../utils/browser';

const STORAGE_KEY = 'clashfree-workspace-v1';

interface State {
  error: Error | null;
  confirmReset: boolean;
}

/** Last resort: without this, one bad saved value would show a blank page on every later visit. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, confirmReset: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  private readonly reset = (): void => {
    if (!this.state.confirmReset) {
      this.setState({ confirmReset: true });
      return;
    }
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-modal max-w-md w-full rounded-[30px] p-6 space-y-4 text-sm" role="alert">
          <h1 className="text-lg font-bold">Something went wrong</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Try reloading first. Your timetable is saved on this device and is not affected by a reload.
          </p>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-full cursor-pointer"
              style={{ background: 'var(--accent-fill)', color: 'var(--accent-fg)' }}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(localStorage.getItem(STORAGE_KEY) ?? '{}', 'clashfree-backup.json', 'application/json')
              }
              className="glass-pill px-4 py-2 rounded-full cursor-pointer"
            >
              Save a backup file
            </button>
            <button
              type="button"
              onClick={this.reset}
              className="glass-pill px-4 py-2 rounded-full cursor-pointer"
              style={{ color: 'var(--danger)' }}
            >
              {this.state.confirmReset ? 'Tap again to erase everything' : 'Still broken? Start fresh'}
            </button>
          </div>
          <p className="font-mono text-[11px] break-words" style={{ color: 'var(--text-muted)' }}>
            {this.state.error.message}
          </p>
        </div>
      </div>
    );
  }
}
