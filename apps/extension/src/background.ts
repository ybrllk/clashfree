import { parseUtarHtmlPages, type ExtensionSyncPayload } from '@clashfree/core';
import { addPageToBasket, resolveTargetUrl } from './basket.js';
import {
  DEFAULT_CLASHFREE_URL,
  UNITREG_LOGIN_URL,
  type ActiveSyncSession,
  type ExtensionSettings,
  type ExtensionStorageState,
  type RuntimeMessage,
} from './protocol.js';

const DEFAULT_SETTINGS: ExtensionSettings = {
  autoLogout: true,
  targetUrl: DEFAULT_CLASHFREE_URL,
};

async function getState(): Promise<ExtensionStorageState> {
  const data = (await chrome.storage.local.get([
    'syncSession',
    'pendingPayload',
    'settings',
    'lastSync',
  ])) as ExtensionStorageState;
  const settings = { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) };
  return {
    syncSession: data.syncSession ?? null,
    pendingPayload: data.pendingPayload ?? null,
    settings: { ...settings, targetUrl: resolveTargetUrl(settings.targetUrl) },
    lastSync: data.lastSync ?? null,
  };
}

// Changes to pendingPayload run one at a time. Otherwise a new sync could be stored between the
// check and the clear in clearDeliveredPayload, and be wiped by it.
let pendingQueue: Promise<unknown> = Promise.resolve();
function changePending(change: () => Promise<void>): Promise<void> {
  const result = pendingQueue.then(change);
  pendingQueue = result.catch(() => {});
  return result;
}

/** Clears the stored sync once the app has it, unless a newer one has replaced it meanwhile. */
function clearDeliveredPayload(verifiedAt: string): Promise<void> {
  return changePending(async () => {
    const { pendingPayload } = await getState();
    if (pendingPayload?.verifiedAt === verifiedAt) {
      await chrome.storage.local.set({ pendingPayload: null });
    }
  });
}

async function deliverToClashFreeTab(payload: ExtensionSyncPayload, targetUrl: string): Promise<void> {
  await changePending(() => chrome.storage.local.set({ pendingPayload: payload }));

  // Prioritize an already-open tab matching targetUrl (never jump to an unrelated dead localhost tab!)
  const tabs = await chrome.tabs.query({});
  const normalizedTarget = targetUrl.replace(/\/$/, '');
  const existing =
    tabs.find((t) => t.url && t.url.startsWith(normalizedTarget)) ??
    tabs.find((t) => t.url && t.url.startsWith(DEFAULT_CLASHFREE_URL)) ??
    (normalizedTarget.includes('localhost')
      ? tabs.find((t) => t.url && t.url.includes('localhost:5173'))
      : undefined);

  if (existing && existing.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) {
      await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
    }
    // Push straight to the open tab. The stored copy stays until the page confirms that the running
    // app got it. If the tab isn't ready, the page picks up pendingPayload when its app starts.
    chrome.tabs.sendMessage(existing.id, { type: 'DELIVER_SYNC_PAYLOAD', payload }).catch(() => {});
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  // Without this catch, a failure (e.g. storage full) would leave the UnitReg pill waiting forever
  const fail = (err: unknown): void =>
    sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });

  (async () => {
    const state = await getState();
    const settings = state.settings ?? DEFAULT_SETTINGS;

    switch (message.type) {
      case 'START_UNITREG_SYNC': {
        const targetUrl = resolveTargetUrl(message.targetUrl || settings.targetUrl);
        const session: ActiveSyncSession = {
          armed: true,
          autoStep: Boolean(message.autoStep),
          startedAt: Date.now(),
          currentPage: 1,
          pagesHtml: [],
          targetUrl,
        };
        await chrome.storage.local.set({
          syncSession: session,
          settings: { ...settings, targetUrl },
        });
        if (message.openTab !== false) {
          await chrome.tabs.create({ url: UNITREG_LOGIN_URL });
        }
        sendResponse({ ok: true, session });
        break;
      }

      case 'GET_SYNC_SESSION': {
        // Expire stale sessions after 20 minutes
        let session = state.syncSession ?? null;
        if (session && Date.now() - session.startedAt > 20 * 60 * 1000) {
          session = null;
          await chrome.storage.local.set({ syncSession: null });
        }
        const pages = (session?.pagesHtml ?? []).filter(Boolean);
        const courseCount = pages.length > 0 ? parseUtarHtmlPages(pages).courses.length : 0;
        sendResponse({ ok: true, session, settings, courseCount, pageCount: pages.length });
        break;
      }

      case 'RECORD_PAGE_HTML': {
        const session: ActiveSyncSession = state.syncSession ?? {
          armed: false,
          autoStep: false,
          startedAt: Date.now(),
          currentPage: message.pageNumber,
          pagesHtml: [],
          targetUrl: settings.targetUrl,
        };
        const pages = addPageToBasket(session.pagesHtml, message.pageNumber, message.html);
        const updated: ActiveSyncSession = {
          ...session,
          // The schedule was reached, so stop steering the tab there. The student must stay free
          // to open any other UnitReg page (such as registration itself).
          armed: false,
          currentPage: message.pageNumber,
          pagesHtml: pages,
        };
        await chrome.storage.local.set({ syncSession: updated });
        const validPages = pages.filter(Boolean);
        const courseCount = parseUtarHtmlPages(validPages).courses.length;
        sendResponse({ ok: true, pageCount: validPages.length, courseCount });
        break;
      }

      case 'FINISH_SYNC': {
        const session = state.syncSession;
        const pages = (session?.pagesHtml ?? []).filter(Boolean);
        const parsed = parseUtarHtmlPages(pages);
        const verifiedAt = new Date().toISOString();
        if (parsed.courses.length === 0) {
          sendResponse({ ok: false, error: 'No courses were captured yet. Open the Course Timetable Preview first.' });
          break;
        }

        const payload: ExtensionSyncPayload = {
          type: 'CLASHFREE_EXTENSION_SYNC',
          version: 1,
          source: 'utar-unitreg',
          trimesterLabel: message.trimesterLabel || `UTAR UnitReg Verified (${parsed.courses.length} courses)`,
          courses: parsed.courses,
          verifiedAt,
        };

        await deliverToClashFreeTab(payload, session?.targetUrl || settings.targetUrl);
        // Empty the basket only after delivery, so a failed send can be retried
        await chrome.storage.local.set({
          syncSession: null,
          lastSync: {
            verifiedAt,
            courseCount: parsed.courses.length,
            pageCount: pages.length,
            trimesterLabel: payload.trimesterLabel,
          },
        });

        sendResponse({
          ok: true,
          courseCount: parsed.courses.length,
          pageCount: pages.length,
          autoLogout: settings.autoLogout,
        });
        break;
      }

      case 'CANCEL_SYNC': {
        await chrome.storage.local.set({ syncSession: null });
        sendResponse({ ok: true });
        break;
      }

      case 'GET_PENDING_PAYLOAD': {
        sendResponse({ ok: true, payload: state.pendingPayload ?? null });
        break;
      }

      case 'CONFIRM_PAYLOAD_DELIVERED': {
        // Without this, the next page reload would apply this old sync again over whatever the
        // student changed since
        await clearDeliveredPayload(message.verifiedAt);
        sendResponse({ ok: true });
        break;
      }

      case 'GET_STATUS': {
        sendResponse({
          ok: true,
          settings,
          lastSync: state.lastSync ?? null,
          armed: Boolean(state.syncSession?.armed),
        });
        break;
      }

      case 'UPDATE_SETTINGS': {
        const nextSettings: ExtensionSettings = {
          ...settings,
          ...message.settings,
        };
        nextSettings.targetUrl = resolveTargetUrl(nextSettings.targetUrl);
        await chrome.storage.local.set({ settings: nextSettings });
        sendResponse({ ok: true, settings: nextSettings });
        break;
      }

      case 'OPEN_CLASHFREE': {
        await chrome.tabs.create({ url: settings.targetUrl || DEFAULT_CLASHFREE_URL });
        sendResponse({ ok: true });
        break;
      }
    }
  })().catch(fail);

  return true; // Keep message channel open for async sendResponse
});
