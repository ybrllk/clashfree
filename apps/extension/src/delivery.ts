import type { ExtensionSyncPayload } from '@clashfree/core';

export interface Handoff {
  /** A sync arrived from the background worker, by push or on page load */
  receive: (payload: ExtensionSyncPayload) => void;
  /** The app said it is running and listening */
  appReady: () => void;
}

/**
 * Holds a sync until the app is really running, then hands it over once.
 *
 * `confirm` lets the background worker drop its stored copy. It must not fire earlier: if the app
 * fails to load (weak Wi-Fi), the stored copy is what a reload picks up.
 */
export function createHandoff(
  post: (payload: ExtensionSyncPayload) => void,
  confirm: (verifiedAt: string) => void
): Handoff {
  let waiting: ExtensionSyncPayload | null = null;
  let ready = false;
  let lastDelivered: string | null = null;

  const deliver = (): void => {
    if (!ready || !waiting) return;
    const payload = waiting;
    waiting = null;
    if (payload.verifiedAt !== lastDelivered) {
      lastDelivered = payload.verifiedAt;
      post(payload);
    }
    confirm(payload.verifiedAt);
  };

  return {
    receive(payload) {
      waiting = payload;
      deliver();
    },
    appReady() {
      ready = true;
      deliver();
    },
  };
}

/** What stays stored after a confirmation: nothing, unless a newer sync has replaced the confirmed one. */
export function afterDelivery(pending: ExtensionSyncPayload | null, verifiedAt: string): ExtensionSyncPayload | null {
  return pending?.verifiedAt === verifiedAt ? null : pending;
}
