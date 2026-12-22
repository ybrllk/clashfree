import type { PersistStorage, StorageValue } from 'zustand/middleware';

const WRITE_DELAY_MS = 250;

export interface PlannerStorage<S> extends PersistStorage<S> {
  /** Another tab saved something this tab hasn't loaded yet */
  changedElsewhere: (name: string) => boolean;
}

/**
 * localStorage adapter for the planner store.
 *
 * A full UnitReg catalog is large, and the default adapter re-serializes all of it on every state
 * change, including toasts and "solving" flags. This one writes only when a saved field actually
 * changed, groups bursts (slider drags) into one write, and reports a full disk instead of throwing.
 */
export function createPlannerStorage<S extends object>(onWriteError: () => void): PlannerStorage<S> {
  /** What is on disk as far as this tab knows, both parsed and as the exact text */
  let onDisk: StorageValue<S> | null = null;
  let onDiskText: string | null = null;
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
      const text = JSON.stringify(value);
      localStorage.setItem(name, text);
      onDisk = value;
      onDiskText = text;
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
        onDiskText = localStorage.getItem(name);
        onDisk = onDiskText ? (JSON.parse(onDiskText) as StorageValue<S>) : null;
        return onDisk;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      const previous = pending?.value ?? onDisk;
      const unchanged =
        previous !== null &&
        previous.version === value.version &&
        (Object.keys(value.state) as Array<keyof S>).every((k) => value.state[k] === previous.state[k]);
      if (unchanged) return;
      pending = { name, value };
      timer ??= setTimeout(flush, WRITE_DELAY_MS);
    },
    removeItem: (name) => {
      pending = null;
      onDisk = null;
      onDiskText = null;
      localStorage.removeItem(name);
    },
    changedElsewhere: (name) => {
      if (pending) return false; // this tab has the newest change, and is about to save it
      const text = localStorage.getItem(name);
      return text !== null && text !== onDiskText;
    },
  };
}
