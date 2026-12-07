import {
  DEFAULT_CLASHFREE_URL,
  type ExtensionSettings,
  type LastSyncSummary,
} from './protocol.js';

const statusTitle = document.getElementById('status-title')!;
const statusDesc = document.getElementById('status-desc')!;
const btnSync = document.getElementById('btn-sync-unitreg') as HTMLButtonElement;
const btnOpenApp = document.getElementById('btn-open-app') as HTMLButtonElement;
const chkAutoLogout = document.getElementById('chk-auto-logout') as HTMLInputElement;
const inputTargetUrl = document.getElementById('input-target-url') as HTMLInputElement;

async function loadStatus(): Promise<void> {
  const res = (await chrome.runtime.sendMessage({ type: 'GET_STATUS' })) as {
    settings: ExtensionSettings;
    lastSync: LastSyncSummary | null;
    armed: boolean;
  };

  chkAutoLogout.checked = res.settings.autoLogout;
  inputTargetUrl.value = res.settings.targetUrl || DEFAULT_CLASHFREE_URL;

  if (res.armed) {
    statusTitle.textContent = 'Sync armed — waiting for UnitReg login';
    statusDesc.textContent = 'Complete login on UTAR UnitReg to auto-collect offered courses.';
  } else if (res.lastSync) {
    const when = new Date(res.lastSync.verifiedAt).toLocaleString();
    statusTitle.textContent = `Last sync: ${res.lastSync.courseCount} courses verified`;
    statusDesc.textContent = `${res.lastSync.pageCount} UnitReg page(s) · ${when}`;
  } else {
    statusTitle.textContent = 'Ready to verify UTAR courses';
    statusDesc.textContent = 'Log in on UTAR’s official site — ClashFree never touches your password.';
  }
}

btnSync.addEventListener('click', async () => {
  const targetUrl = inputTargetUrl.value.trim() || DEFAULT_CLASHFREE_URL;
  await chrome.runtime.sendMessage({
    type: 'START_UNITREG_SYNC',
    targetUrl,
    openTab: true,
  });
  window.close();
});

btnOpenApp.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'OPEN_CLASHFREE' });
  window.close();
});

chkAutoLogout.addEventListener('change', async () => {
  await chrome.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: { autoLogout: chkAutoLogout.checked },
  });
});

inputTargetUrl.addEventListener('change', async () => {
  const cleaned = inputTargetUrl.value.trim() || DEFAULT_CLASHFREE_URL;
  inputTargetUrl.value = cleaned;
  await chrome.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: { targetUrl: cleaned },
  });
});

void loadStatus();
