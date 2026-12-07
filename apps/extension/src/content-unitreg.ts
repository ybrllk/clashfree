import {
  buildUnitRegPageRequest,
  detectReferencedPages,
  detectUnitRegBlockReason,
  extractOverviewHtml,
  extractTrimesterLabel,
  hasNextUnitRegPage,
  submitUnitRegPageForm,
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
      maxWidth: '460px',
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
 * Fetches remaining pages (2, 3, 4...) in-place using same-origin credentials via UTAR's
 * `frmRefresh` GET/POST form so all ~40+ subjects across every page collect cleanly in ~1–2s
 * without MV3 blocking `javascript:changePage(...)` links.
 */
async function collectAllPagesInPlace(
  initialPageNum: number,
  initialFullHtml: string
): Promise<{ collectedCount: number; usedFormFallback: boolean }> {
  const collectedFingerprints = new Set<string>();

  const fingerprint = (html: string): string => {
    const overview = extractOverviewHtml(html);
    // Use course header matches as fingerprint to avoid infinite loops if server returns same page
    const codes = overview.match(/[A-Z]{2,5}\d{3,5}[A-Z]?\s*[-–—]/g) ?? [];
    return codes.slice(0, 8).join('|') || overview.slice(0, 300);
  };

  // Record current DOM page
  const page1Overview = document.getElementById('overviewSector')?.outerHTML || initialFullHtml;
  collectedFingerprints.add(fingerprint(initialFullHtml));
  await chrome.runtime.sendMessage({
    type: 'RECORD_PAGE_HTML',
    pageNumber: initialPageNum,
    html: page1Overview,
  });

  let currentPage = initialPageNum;
  let currentFullHtml = initialFullHtml;
  let totalCollected = 1;

  // Determine initial visible page count for nice progress messages
  let knownMaxPage = Math.max(...detectReferencedPages(currentFullHtml), currentPage);

  // If user clicked Sync while already on Page > 1, fetch Page 1 first as well
  if (initialPageNum > 1) {
    try {
      const req1 = buildUnitRegPageRequest(document, window.location.href, 1);
      const resp1 = await fetch(req1.url, {
        method: req1.method,
        credentials: 'include',
        body: req1.body,
      });
      if (resp1.ok) {
        const html1 = await resp1.text();
        const fp1 = fingerprint(html1);
        if (!detectUnitRegBlockReason(html1) && !collectedFingerprints.has(fp1)) {
          collectedFingerprints.add(fp1);
          await chrome.runtime.sendMessage({
            type: 'RECORD_PAGE_HTML',
            pageNumber: 1,
            html: extractOverviewHtml(html1),
          });
          totalCollected++;
          currentFullHtml = html1;
          currentPage = 1;
          knownMaxPage = Math.max(knownMaxPage, ...detectReferencedPages(html1));
        }
      }
    } catch {
      // Non-fatal: continue forward from current page
    }
  }

  while (currentPage < MAX_UNITREG_PAGES && (hasNextUnitRegPage(currentFullHtml, currentPage) || currentPage < knownMaxPage)) {
    const nextPage = currentPage + 1;
    ensureFloatingPill(`Reading offered courses (Page ${nextPage} of ${Math.max(knownMaxPage, nextPage)})…`);

    try {
      const req = buildUnitRegPageRequest(document, window.location.href, nextPage);
      const resp = await fetch(req.url, {
        method: req.method,
        credentials: 'include',
        body: req.body,
      });

      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }

      const nextHtml = await resp.text();
      if (detectUnitRegBlockReason(nextHtml)) {
        break;
      }

      const fp = fingerprint(nextHtml);
      if (collectedFingerprints.has(fp)) {
        // Server returned an already-seen page -> stop cleanly
        break;
      }

      collectedFingerprints.add(fp);
      await chrome.runtime.sendMessage({
        type: 'RECORD_PAGE_HTML',
        pageNumber: nextPage,
        html: extractOverviewHtml(nextHtml),
      });

      totalCollected++;
      currentPage = nextPage;
      currentFullHtml = nextHtml;
      knownMaxPage = Math.max(knownMaxPage, ...detectReferencedPages(nextHtml));
    } catch {
      // Fallback: submit frmRefresh form natively so the browser navigates to nextPage
      ensureFloatingPill(`Navigating to Page ${nextPage}…`);
      if (submitUnitRegPageForm(document, nextPage)) {
        return { collectedCount: totalCollected, usedFormFallback: true };
      }
      break;
    }
  }

  return { collectedCount: totalCollected, usedFormFallback: false };
}

async function runCollector(session: ActiveSyncSession, settings: ExtensionSettings): Promise<void> {
  const url = window.location.href;
  const isLogin = url.toLowerCase().includes('login');
  const isLogout = url.toLowerCase().includes('logout');
  const isSchedule = url.toLowerCase().includes('masterschedule');

  if (isLogout) {
    ensureFloatingPill('Synced to ClashFree & logged out safely.');
    return;
  }

  // NEVER touch or inspect login form inputs — wait patiently for user to sign in on UTAR's own page
  if (isLogin) {
    if (session.armed) {
      ensureFloatingPill('Log in to UTAR — ClashFree will auto-sync all offered courses right after.');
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
      String(session.pagesHtml.length + 1),
    10
  );
  const currentPageNum = !Number.isNaN(currentReqCPage) && currentReqCPage >= 1 ? currentReqCPage : 1;

  if (!session.armed) {
    const pagesDetected = detectReferencedPages(fullHtml);
    const maxPages = Math.max(...pagesDetected);
    ensureFloatingPill(
      blockReason
        ? `ClashFree: ${blockReason}`
        : `Course Timetable Preview detected (${maxPages} page${maxPages === 1 ? '' : 's'})`,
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

  ensureFloatingPill(`Reading offered courses (Page ${currentPageNum})…`);
  const { usedFormFallback } = await collectAllPagesInPlace(currentPageNum, fullHtml);
  if (usedFormFallback) {
    return; // Browser is navigating to next page; runCollector will resume automatically on load
  }

  // All pages collected — finalize sync & hand off to ClashFree
  const trimesterLabel = extractTrimesterLabel(fullHtml);
  ensureFloatingPill('Parsing all pages & opening ClashFree…');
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
