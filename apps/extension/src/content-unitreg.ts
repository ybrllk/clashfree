import {
  detectUnitRegBlockReason,
  extractTrimesterLabel,
  findPaginationElement,
  hasNextUnitRegPage,
} from './pagination.js';
import {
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
      background: 'rgba(255, 255, 255, 0.86)',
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
      maxWidth: '420px',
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
      ensureFloatingPill('Log in to UTAR — ClashFree will auto-sync offered courses right after.');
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
      ensureFloatingPill('Sync your offered courses to ClashFree?', 'Sync Now', async () => {
        await chrome.runtime.sendMessage({ type: 'START_UNITREG_SYNC', openTab: false });
        window.location.href = `${window.location.origin}${UNITREG_SCHEDULE_PATH}`;
      });
    }
    return;
  }

  // On masterSchedule.jsp
  const bodyHtml = document.getElementById('overviewSector')?.outerHTML || document.body.innerHTML;
  const fullHtml = document.body.innerHTML;
  const blockReason = detectUnitRegBlockReason(fullHtml);

  if (!session.armed) {
    ensureFloatingPill(
      blockReason ? `ClashFree: ${blockReason}` : 'Course Timetable Preview detected!',
      blockReason ? undefined : 'Send to ClashFree',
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

  const pageNum = session.pagesHtml.length + 1;
  ensureFloatingPill(`Reading offered courses (Page ${pageNum})…`);

  await chrome.runtime.sendMessage({
    type: 'RECORD_PAGE_HTML',
    pageNumber: pageNum,
    html: bodyHtml,
  });

  if (hasNextUnitRegPage(fullHtml, pageNum)) {
    const nextPage = pageNum + 1;
    const nextEl = findPaginationElement(document, nextPage);
    if (nextEl) {
      ensureFloatingPill(`Advancing to Page ${nextPage}…`);
      setTimeout(() => nextEl.click(), 250);
      return;
    }
  }

  // Last page reached — finalize sync & hand off to ClashFree
  const trimesterLabel = extractTrimesterLabel(fullHtml);
  ensureFloatingPill('Parsing & opening ClashFree…');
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
