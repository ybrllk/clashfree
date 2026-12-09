import {
  detectUnitRegBlockReason,
  extractOverviewHtml,
  extractTrimesterLabel,
  submitUnitRegPageForm,
} from './pagination.js';
import {
  UNITREG_LOGOUT_PATH,
  UNITREG_SCHEDULE_PATH,
  type ActiveSyncSession,
  type ExtensionSettings,
} from './protocol.js';

const PILL_ID = 'clashfree-unitreg-pill';

interface PillButton {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

function renderFloatingPill(title: string, subtitle?: string, buttons: PillButton[] = []): void {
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
      background: 'rgba(255, 255, 255, 0.92)',
      backdropFilter: 'blur(22px) saturate(185%)',
      WebkitBackdropFilter: 'blur(22px) saturate(185%)',
      border: '1px solid rgba(15, 23, 42, 0.14)',
      boxShadow: '0 14px 36px rgba(15, 23, 42, 0.22)',
      borderRadius: '22px',
      padding: '12px 16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      color: '#0f172a',
      fontSize: '12px',
      maxWidth: '420px',
    });
    document.body.appendChild(root);
  }

  root.innerHTML = '';

  const topRow = document.createElement('div');
  Object.assign(topRow.style, {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  });

  const badge = document.createElement('span');
  Object.assign(badge.style, {
    width: '28px',
    height: '28px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: '0',
  });
  badge.innerHTML = `<svg width="28" height="28" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="cf-pill-top" x1="4" y1="4" x2="124" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0A84FF"/><stop offset="100%" stop-color="#5856D6"/></linearGradient></defs><rect x="4" y="4" width="120" height="120" rx="28" fill="#FFFFFF"/><rect x="4.5" y="4.5" width="119" height="119" rx="27.5" stroke="#0F172A" stroke-opacity="0.12"/><path d="M4 32C4 16.536 16.536 4 32 4H96C111.464 4 124 16.536 124 32V42H4V32Z" fill="url(#cf-pill-top)"/><rect x="34" y="16" width="10" height="14" rx="5" fill="#FFFFFF" fill-opacity="0.92"/><rect x="84" y="16" width="10" height="14" rx="5" fill="#FFFFFF" fill-opacity="0.92"/><rect x="20" y="54" width="42" height="22" rx="6" fill="#007AFF" fill-opacity="0.18"/><rect x="20" y="54" width="6" height="22" rx="3" fill="#007AFF"/><rect x="66" y="54" width="42" height="22" rx="6" fill="#34C759" fill-opacity="0.20"/><rect x="66" y="54" width="6" height="22" rx="3" fill="#34C759"/><rect x="20" y="84" width="60" height="22" rx="6" fill="#AF52DE" fill-opacity="0.18"/><rect x="20" y="84" width="6" height="22" rx="3" fill="#AF52DE"/><rect x="86" y="84" width="22" height="22" rx="6" fill="#FF9500" fill-opacity="0.22"/><rect x="86" y="84" width="6" height="22" rx="3" fill="#FF9500"/></svg>`;
  topRow.appendChild(badge);

  const textCol = document.createElement('div');
  const titleEl = document.createElement('div');
  titleEl.textContent = title;
  titleEl.style.fontWeight = '700';
  titleEl.style.lineHeight = '1.3';
  textCol.appendChild(titleEl);

  if (subtitle) {
    const subEl = document.createElement('div');
    subEl.textContent = subtitle;
    subEl.style.fontSize = '11px';
    subEl.style.color = '#475569';
    subEl.style.marginTop = '2px';
    subEl.style.lineHeight = '1.35';
    textCol.appendChild(subEl);
  }

  topRow.appendChild(textCol);
  root.appendChild(topRow);

  if (buttons.length > 0) {
    const btnRow = document.createElement('div');
    Object.assign(btnRow.style, {
      display: 'flex',
      flexWrap: 'wrap',
      gap: '6px',
      paddingLeft: '36px',
    });

    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.label;
      Object.assign(btn.style, {
        border: b.primary ? 'none' : '1px solid rgba(15, 23, 42, 0.14)',
        borderRadius: '9999px',
        background: b.primary ? '#007aff' : 'rgba(255, 255, 255, 0.85)',
        color: b.primary ? '#ffffff' : '#0f172a',
        padding: '6px 12px',
        fontSize: '12px',
        fontWeight: '600',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      });
      btn.addEventListener('click', b.onClick);
      btnRow.appendChild(btn);
    }

    root.appendChild(btnRow);
  }
}

function getCurrentPageNumber(): number {
  const fromInput = document.querySelector<HTMLInputElement>(
    'form[name="frmRefresh"] input[name="reqCPage"], input[name="reqCPage"]'
  )?.value;
  const fromUrl = new URLSearchParams(window.location.search).get('reqCPage');
  const parsed = parseInt(fromInput ?? fromUrl ?? '1', 10);
  return !Number.isNaN(parsed) && parsed >= 1 ? parsed : 1;
}

async function finishAndSendToClashFree(fullHtml: string, settings: ExtensionSettings): Promise<void> {
  const trimesterLabel = extractTrimesterLabel(fullHtml);
  renderFloatingPill('Sending all captured courses to ClashFree…');
  const finishRes = (await chrome.runtime.sendMessage({
    type: 'FINISH_SYNC',
    trimesterLabel,
  })) as { courseCount: number; pageCount: number; autoLogout: boolean };

  renderFloatingPill(
    `Sent ${finishRes.courseCount} courses (${finishRes.pageCount} page${finishRes.pageCount === 1 ? '' : 's'})!`,
    'Switched to your ClashFree tab.'
  );

  if (finishRes.autoLogout ?? settings.autoLogout) {
    setTimeout(() => {
      window.location.href = `${window.location.origin}${UNITREG_LOGOUT_PATH}`;
    }, 800);
  }
}

async function runCollector(
  session: ActiveSyncSession,
  settings: ExtensionSettings
): Promise<void> {
  const url = window.location.href;
  const isLogin = url.toLowerCase().includes('login');
  const isLogout = url.toLowerCase().includes('logout');
  const isSchedule = url.toLowerCase().includes('masterschedule');

  if (isLogout) {
    renderFloatingPill('Synced to ClashFree & logged out safely.');
    return;
  }

  // NEVER read login form fields
  if (isLogin) {
    renderFloatingPill(
      session.armed ? 'ClashFree Sync Armed' : 'ClashFree Sync Ready',
      'Log in on UTAR’s site — ClashFree will auto-capture every schedule page you open.'
    );
    return;
  }

  // Logged in, not yet on masterSchedule.jsp
  if (!isSchedule) {
    if (session.armed) {
      renderFloatingPill('Opening Course Timetable Preview…');
      window.location.href = `${window.location.origin}${UNITREG_SCHEDULE_PATH}`;
    } else {
      renderFloatingPill(
        'ClashFree Ready',
        'Open Course Timetable Preview to capture all offered courses.',
        [
          {
            label: 'Open Timetable Preview',
            primary: true,
            onClick: async () => {
              await chrome.runtime.sendMessage({ type: 'START_UNITREG_SYNC', openTab: false });
              window.location.href = `${window.location.origin}${UNITREG_SCHEDULE_PATH}`;
            },
          },
        ]
      );
    }
    return;
  }

  // On masterSchedule.jsp — ALWAYS auto-capture the current visible page into the multi-page basket!
  const fullHtml = document.body.innerHTML;
  const blockReason = detectUnitRegBlockReason(fullHtml);
  const pageNum = getCurrentPageNumber();
  const overviewHtml = document.getElementById('overviewSector')?.outerHTML || extractOverviewHtml(fullHtml);

  if (blockReason) {
    renderFloatingPill('ClashFree', blockReason, [
      {
        label: 'Force Capture Page',
        onClick: async () => {
          const rec = (await chrome.runtime.sendMessage({
            type: 'RECORD_PAGE_HTML',
            pageNumber: pageNum,
            html: overviewHtml,
          })) as { courseCount: number; pageCount: number };
          renderFloatingPill(
            `Captured ${rec.courseCount} courses (${rec.pageCount} page${rec.pageCount === 1 ? '' : 's'})`,
            'Click Send to ClashFree when done.',
            [
              {
                label: `Send ${rec.courseCount} Courses to ClashFree`,
                primary: true,
                onClick: () => void finishAndSendToClashFree(fullHtml, settings),
              },
            ]
          );
        },
      },
    ]);
    return;
  }

  // Auto-record THIS page into the basket (deduplicated by pageNum in background.ts!)
  const rec = (await chrome.runtime.sendMessage({
    type: 'RECORD_PAGE_HTML',
    pageNumber: pageNum,
    html: overviewHtml,
  })) as { courseCount: number; pageCount: number };

  const hasFrmRefresh = Boolean(
    document.forms.namedItem('frmRefresh') || document.querySelector('input[name="reqCPage"]')
  );

  const buttons: PillButton[] = [
    {
      label: `Send ${rec.courseCount} Courses to ClashFree`,
      primary: true,
      onClick: () => void finishAndSendToClashFree(fullHtml, settings),
    },
  ];

  if (hasFrmRefresh) {
    buttons.push({
      label: `Next Page (${pageNum + 1}) →`,
      onClick: () => {
        renderFloatingPill(`Loading Page ${pageNum + 1}…`, `Basket has ${rec.courseCount} courses so far.`);
        submitUnitRegPageForm(document, pageNum + 1);
      },
    });
  }

  if (rec.pageCount > 1) {
    buttons.push({
      label: 'Reset Basket',
      onClick: async () => {
        await chrome.runtime.sendMessage({ type: 'CANCEL_SYNC' });
        window.location.reload();
      },
    });
  }

  renderFloatingPill(
    `Page ${pageNum} captured · Total: ${rec.courseCount} courses (${rec.pageCount} page${rec.pageCount === 1 ? '' : 's'})`,
    'Click Page 2, 3, 4 on UnitReg (or Next Page →) — each page auto-adds to your basket. Hit Send when done!',
    buttons
  );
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
    // Ignore if extension reloaded
  }
})();
