import type { ExtensionSyncPayload } from '@clashfree/core';

// Announce extension availability to ClashFree web app
function announceReady(): void {
  document.documentElement.dataset.clashfreeExtension = '1';
  window.postMessage(
    { type: 'CLASHFREE_EXTENSION_READY', version: 1 },
    window.location.origin
  );
}

// A payload picked up before the React app is listening waits here until the app says hello
let waitingPayload: ExtensionSyncPayload | null = null;
let appReady = false;

function forwardPayloadToPage(payload: ExtensionSyncPayload): void {
  if (appReady) window.postMessage(payload, window.location.origin);
  else waitingPayload = payload;
}

function onAppReady(): void {
  appReady = true;
  if (waitingPayload) {
    window.postMessage(waitingPayload, window.location.origin);
    waitingPayload = null;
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
    onAppReady();
    return;
  }
  if (data.type === 'CLASHFREE_APP_READY') {
    onAppReady();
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

// Receive live pushed payloads from background.ts
chrome.runtime.onMessage.addListener((message: { type?: string; payload?: ExtensionSyncPayload }) => {
  if (message.type === 'DELIVER_SYNC_PAYLOAD' && message.payload) {
    forwardPayloadToPage(message.payload);
  }
});

// Announce ready & consume any pending payload stored while ClashFree tab was opening
announceReady();

void (async () => {
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'CONSUME_PENDING_PAYLOAD' })) as {
      payload?: ExtensionSyncPayload | null;
    };
    if (res?.payload) {
      forwardPayloadToPage(res.payload);
    }
  } catch {
    // Ignore if service worker is waking up
  }
})();
