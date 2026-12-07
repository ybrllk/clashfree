import type { ExtensionSyncPayload } from '@clashfree/core';

// Announce extension availability to ClashFree web app
function announceReady(): void {
  document.documentElement.dataset.clashfreeExtension = '1';
  window.postMessage(
    { type: 'CLASHFREE_EXTENSION_READY', version: 1 },
    window.location.origin
  );
}

function forwardPayloadToPage(payload: ExtensionSyncPayload): void {
  window.postMessage(payload, window.location.origin);
}

// Listen for requests from the ClashFree web app (e.g. clicking "Sync from UTAR UnitReg")
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data as { type?: string } | undefined;
  if (!data) return;

  if (data.type === 'CLASHFREE_PING_EXTENSION') {
    announceReady();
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
      // Wait a tick for React app listeners to attach on initial load
      setTimeout(() => forwardPayloadToPage(res.payload!), 350);
    }
  } catch {
    // Ignore if service worker is waking up
  }
})();
