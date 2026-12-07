import { parseUtarHtml } from '@clashfree/core';
import {
  buildUnitRegPageRequest,
  detectUnitRegBlockReason,
  extractOverviewHtml,
  extractTrimesterLabel,
} from './pagination.js';
import {
  MAX_UNITREG_PAGES,
  UNITREG_LOGOUT_PATH,
  UNITREG_SCHEDULE_PATH,
  type ActiveSyncSession,
  type ExtensionSettings,
} from './protocol.js';

const PILL_ID = 'clashfree-unitreg-pill';

function ensureFloatingPill(text: string, buttonLabel?: string, onButtonClick?: () => void): void {
  let root = document.getElementById(PILL_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = PILL_ID;
    Object.assign(root.style, {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      zIndex: '2147483647',
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
      background: 'rgba(255, 255, 255, 0.88)',
      backdropFilter: 'blur(20px) saturate(180%)',
      WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      border: '1px solid rgba(15, 23, 42, 0.14)',
      boxShadow: '0 12px 32px rgba(15, 23, 42, 0.18)',
      borderRadius: '9999px',
      padding: '10px 16px',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      color: '#0f172a',
      fontSize: '12px',
      fontWeight: '600',
      maxWidth: '480px',
    });
    document.body.appendChild(root);
  }

  root.innerHTML = '';

  const badge = document.createElement('span');
  badge.textContent = 'CF';
  Object.assign(badge.style, {
    width: '24px',
    height: '24px',
    borderRadius: '50%',
    background: '#007aff',
    color: '#ffffff',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '11px',
    fontWeight: '700',
    flexShrink: '0',
  });
  root.appendChild(badge);

  const msg = document.createElement('span');
  msg.textContent = text;
  root.appendChild(msg);

  if (buttonLabel && onButtonClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = buttonLabel;
    Object.assign(btn.style, {
      border: 'none',
      borderRadius: '9999px',
      background: '#007aff',
      color: '#ffffff',
      padding: '6px 12px',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    });
    btn.addEventListener('click', onButtonClick);
    root.appendChild(btn);
  }
}

/**
 * Unconditionally probes `frmRefresh` pages 1, 2, 3, ... via same-origin `fetch()`
 * without relying on fragile pagination link markup (e.g. `javascript:changePage`).
 * Stops cleanly as soon as a probed page returns 0 new courses or duplicates already-seen slots.
 */
async function collectAllPagesViaFrmRefresh(
  initialPageNum: number,
  initialFullHtml: string
): Promise<{ pageCount: number; courseCount: number }> {
  const seenCourseKeys = new Set<string>();
  const seenSlotIds = new Set<string>();
  let recordedPages = 0;

  const inspectAndRecord = async (pageNum: number, rawHtml: string): Promise<boolean> => {
    const overview = extractOverviewHtml(rawHtml);
    const parsed = parseUtarHtml(overview);
    if (parsed.courses.length === 0) {
      return false;
    }

    // Check if this page contributes any new course OR any new slot option (handles courses split across page breaks!)
    let foundNew = false;
    for (const c of parsed.courses) {
      if (!seenCourseKeys.has(c.code)) {
        seenCourseKeys.add(c.code);
        foundNew = true;
      }
      for (const comp of c.components) {
        for (const opt of comp.options) {
          if (!seenSlotIds.has(opt.id)) {
            seenSlotIds.add(opt.id);
            foundNew = true;
          }
        }
      }
    }

    if (!foundNew) {
      return false;
    }

    recordedPages++;
    await chrome.runtime.sendMessage({
      type: 'RECORD_PAGE_HTML',
      pageNumber: recordedPages,
      html: overview,
    });
    return true;
  };

  // 1. Record the currently loaded page first
  const currentOverview = document.getElementById('overviewSector')?.outerHTML || initialFullHtml;
  await inspectAndRecord(initialPageNum, currentOverview);
  ensureFloatingPill(`Page ${initialPageNum}: ${seenCourseKeys.size} courses found — checking next pages…`);

  // 2. Check if frmRefresh / reqCPage form exists so we can probe pages 1..N
  const hasFrmRefresh = Boolean(
    document.forms.namedItem('frmRefresh') ||
      document.querySelector('input[name="reqCPage"], select[name="reqCPage"]')
  );

  if (!hasFrmRefresh) {
    return { pageCount: recordedPages, courseCount: seenCourseKeys.size };
  }

  // 3. Probe pages sequentially starting from Page 1 (skipping initialPageNum which is already recorded)
  for (let page = 1; page <= MAX_UNITREG_PAGES; page++) {
    if (page === initialPageNum) continue;

    ensureFloatingPill(`Scanning Page ${page} (${seenCourseKeys.size} courses found so far)…`);

    try {
      const req = buildUnitRegPageRequest(document, window.location.href, page);
      const resp = await fetch(req.url, {
        method: req.method,
        credentials: 'include',
        body: req.body,
      });

      if (!resp.ok) break;
      const html = await resp.text();

      const added = await inspectAndRecord(page, html);
      if (!added) {
        // Reached end of pages (empty table or wrapped/repeated page)
        if (page > initialPageNum) {
          break;
        }
      }
    } catch {
      break;
    }
  }

  return { pageCount: recordedPages, courseCount: seenCourseKeys.size };
}

async function runCollector(session: ActiveSyncSession, settings: ExtensionSettings): Promise<void> {
  const url = window.location.href;
  const isLogin = url.toLowerCase().includes('login');
  const isLogout = url.toLowerCase().includes('logout');
  const isSchedule = url.toLowerCase().includes('masterschedule');

  if (isLogout) {
    ensureFloatingPill('Synced all offered courses to ClashFree & logged out safely.');
    return;
  }

  // NEVER touch or inspect login form inputs — wait patiently for user to sign in on UTAR's own page
  if (isLogin) {
    if (session.armed) {
      ensureFloatingPill('Log in to UTAR — ClashFree will auto-sync all pages right after.');
    } else {
      ensureFloatingPill('ClashFree ready. Log in to sync offered courses.');
    }
    return;
  }

  // User is logged in! If armed and not on masterSchedule.jsp yet, navigate there automatically
  if (!isSchedule) {
    if (session.armed) {
      ensureFloatingPill('Logged in! Opening Course Timetable Preview…');
      window.location.href = `${window.location.origin}${UNITREG_SCHEDULE_PATH}`;
    } else {
      ensureFloatingPill('Sync all offered courses to ClashFree?', 'Sync Now', async () => {
        await chrome.runtime.sendMessage({ type: 'START_UNITREG_SYNC', openTab: false });
        window.location.href = `${window.location.origin}${UNITREG_SCHEDULE_PATH}`;
      });
    }
    return;
  }

  // On masterSchedule.jsp
  const fullHtml = document.body.innerHTML;
  const blockReason = detectUnitRegBlockReason(fullHtml);
  const currentReqCPage = parseInt(
    document.querySelector<HTMLInputElement>('form[name="frmRefresh"] input[name="reqCPage"]')?.value ??
      new URLSearchParams(window.location.search).get('reqCPage') ??
      '1',
    10
  );
  const currentPageNum = !Number.isNaN(currentReqCPage) && currentReqCPage >= 1 ? currentReqCPage : 1;

  if (!session.armed) {
    ensureFloatingPill(
      blockReason ? `ClashFree: ${blockReason}` : 'Course Timetable Preview ready',
      blockReason ? undefined : 'Send All Pages to ClashFree',
      blockReason
        ? undefined
        : async () => {
            await chrome.runtime.sendMessage({ type: 'START_UNITREG_SYNC', openTab: false });
            const refreshed = (await chrome.runtime.sendMessage({ type: 'GET_SYNC_SESSION' })) as {
              session: ActiveSyncSession;
              settings: ExtensionSettings;
            };
            await runCollector(refreshed.session, refreshed.settings);
          }
    );
    return;
  }

  if (blockReason) {
    await chrome.runtime.sendMessage({ type: 'CANCEL_SYNC', reason: blockReason });
    const bodyHtml = document.getElementById('overviewSector')?.outerHTML || fullHtml;
    ensureFloatingPill(`${blockReason}`, 'Sync Page Anyway', async () => {
      await chrome.runtime.sendMessage({ type: 'RECORD_PAGE_HTML', pageNumber: 1, html: bodyHtml });
      await chrome.runtime.sendMessage({
        type: 'FINISH_SYNC',
        trimesterLabel: extractTrimesterLabel(fullHtml),
      });
      ensureFloatingPill('Sent page to ClashFree!');
    });
    return;
  }

  await collectAllPagesViaFrmRefresh(currentPageNum, fullHtml);

  // All pages collected — finalize sync & hand off to ClashFree
  const trimesterLabel = extractTrimesterLabel(fullHtml);
  ensureFloatingPill('Finalizing & opening ClashFree…');
  const finishRes = (await chrome.runtime.sendMessage({
    type: 'FINISH_SYNC',
    trimesterLabel,
  })) as { courseCount: number; pageCount: number; autoLogout: boolean };

  ensureFloatingPill(
    `Synced ${finishRes.courseCount} offered courses (${finishRes.pageCount} page${finishRes.pageCount === 1 ? '' : 's'}) to ClashFree!`
  );

  if (finishRes.autoLogout ?? settings.autoLogout) {
    setTimeout(() => {
      window.location.href = `${window.location.origin}${UNITREG_LOGOUT_PATH}`;
    }, 600);
  }
}

void (async () => {
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_SYNC_SESSION' })) as {
      session: ActiveSyncSession | null;
      settings: ExtensionSettings;
    };
    const session: ActiveSyncSession = res.session ?? {
      armed: false,
      startedAt: 0,
      currentPage: 1,
      pagesHtml: [],
      targetUrl: res.settings.targetUrl,
    };
    await runCollector(session, res.settings);
  } catch {
    // Extension context invalidated during reload — ignore cleanly
  }
})();
