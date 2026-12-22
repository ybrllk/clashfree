import type { ExtensionSyncPayload } from '@clashfree/core';
import { createHandoff } from './delivery.js';

// Announce extension availability to ClashFree web app
function announceReady(): void {
  document.documentElement.dataset.clashfreeExtension = '1';
  window.postMessage(
    { type: 'CLASHFREE_EXTENSION_READY', version: 1 },
    window.location.origin
  );
}

const handoff = createHandoff(
  (payload) => window.postMessage(payload, window.location.origin),
  (verifiedAt) => void chrome.runtime.sendMessage({ type: 'CONFIRM_DELIVERY', verifiedAt }).catch(() => {})
);

// Listen for requests from the ClashFree web app (e.g. clicking "Sync from UTAR UnitReg")
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data as { type?: string } | undefined;
  if (!data) return;

  // The app pings when it mounts (script loaded first) or answers our READY (app mounted first)
  if (data.type === 'CLASHFREE_PING_EXTENSION') {
    announceReady();
    handoff.appReady();
    return;
  }
  if (data.type === 'CLASHFREE_APP_READY') {
    handoff.appReady();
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
    handoff.receive(message.payload);
  }
});

// Announce ready & ask for any payload stored while ClashFree tab was opening
announceReady();

void (async () => {
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_PENDING_PAYLOAD' })) as {
      payload?: ExtensionSyncPayload | null;
    };
    if (res?.payload) {
      handoff.receive(res.payload);
    }
  } catch {
    // Ignore if service worker is waking up
  }
})();
