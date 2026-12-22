import type { PersistStorage, StorageValue } from 'zustand/middleware';

const WRITE_DELAY_MS = 250;

/**
 * localStorage adapter for the planner store.
 *
 * A full UnitReg catalog is large, and the default adapter re-serializes all of it on every state
 * change, including toasts and "solving" flags. This one writes only when a saved field actually
 * changed, groups bursts (slider drags) into one write, and reports a full disk instead of throwing.
 */
export function createPlannerStorage<S extends object>(onWriteError: () => void): PersistStorage<S> {
  let lastWritten: S | null = null;
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let warned = false;

  const flush = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    const { name, value } = pending;
    pending = null;
    try {
      localStorage.setItem(name, JSON.stringify(value));
      lastWritten = value.state;
      warned = false;
    } catch {
      if (!warned) {
        warned = true;
        onWriteError();
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }

  return {
    getItem: (name) => {
      try {
        const raw = localStorage.getItem(name);
        return raw ? (JSON.parse(raw) as StorageValue<S>) : null;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      const previous = pending?.value.state ?? lastWritten;
      if (previous && (Object.keys(value.state) as Array<keyof S>).every((k) => value.state[k] === previous[k])) return;
      pending = { name, value };
      timer ??= setTimeout(flush, WRITE_DELAY_MS);
    },
    removeItem: (name) => {
      pending = null;
      lastWritten = null;
      localStorage.removeItem(name);
    },
  };
}
