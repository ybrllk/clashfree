import type { ExtensionSyncPayload } from '@clashfree/core';

// Announce extension availability to ClashFree web app
function announceReady(): void {
  document.documentElement.dataset.clashfreeExtension = '1';
  window.postMessage(
    { type: 'CLASHFREE_EXTENSION_READY', version: 1 },
    window.location.origin
  );
}

let appReady = false;
/** verifiedAt of the last sync given to the app on this page load */
let lastHandedOver: string | null = null;

/** Gives a sync to the running app, then lets the background drop its stored copy. */
function handOver(payload: ExtensionSyncPayload): void {
  if (payload.verifiedAt === lastHandedOver) return;
  lastHandedOver = payload.verifiedAt;
  window.postMessage(payload, window.location.origin);
  chrome.runtime
    .sendMessage({ type: 'CONFIRM_PAYLOAD_DELIVERED', verifiedAt: payload.verifiedAt })
    .catch(() => {});
}

// The stored sync is only fetched once the app is listening. If the app's JavaScript never loads,
// the sync stays in storage and the next page load gets it.
async function onAppReady(): Promise<void> {
  if (appReady) return;
  appReady = true;
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_PENDING_PAYLOAD' })) as {
      payload?: ExtensionSyncPayload | null;
    };
    // A sync pushed while we were asking is at least as new as the stored one we asked for
    if (res?.payload && lastHandedOver === null) handOver(res.payload);
  } catch {
    // The sync is still stored, so the next page load retries
  }
}

// Listen for requests from the ClashFree web app (e.g. clicking "Sync from UTAR UnitReg")
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data as { type?: string } | undefined;
  if (!data) return;

  // The app pings when it mounts (script loaded first) or answers our READY (app mounted first)
  if (data.type === 'CLASHFREE_PING_EXTENSION') {
    announceReady();
    void onAppReady();
    return;
  }
  if (data.type === 'CLASHFREE_APP_READY') {
    void onAppReady();
    return;
  }

  if (data.type === 'CLASHFREE_REQUEST_UNITREG_SYNC') {
    void chrome.runtime.sendMessage({
      type: 'START_UNITREG_SYNC',
      targetUrl: `${window.location.origin}${window.location.pathname}`,
      openTab: true,
    });
  }
});

// Receive live pushed payloads from background.ts. Before the app is ready they can be ignored:
// background.ts stores every sync before pushing it, and onAppReady picks it up from there.
chrome.runtime.onMessage.addListener((message: { type?: string; payload?: ExtensionSyncPayload }) => {
  if (message.type === 'DELIVER_SYNC_PAYLOAD' && message.payload && appReady) {
    handOver(message.payload);
  }
});

announceReady();
