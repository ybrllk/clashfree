import type { ExtensionSyncPayload } from '@clashfree/core';

export const UNITREG_LOGIN_URL = 'https://unitreg.utar.edu.my/portal/courseRegStu/login.jsp';
export const UNITREG_SCHEDULE_PATH = '/portal/courseRegStu/schedule/masterSchedule.jsp';
export const UNITREG_LOGOUT_PATH = '/portal/courseRegStu/logout.jsp';
export const DEFAULT_CLASHFREE_URL = 'https://clashfree.barryhuong.com/';
/** Earlier addresses that now redirect to DEFAULT_CLASHFREE_URL */
export const RETIRED_CLASHFREE_URLS = ['https://ybrllk.github.io/clashfree'];

export interface ActiveSyncSession {
  armed: boolean;
  autoStep?: boolean;
  startedAt: number;
  currentPage: number;
  /** One entry per captured page ('' = not captured yet) */
  pagesHtml: string[];
  targetUrl: string;
}

export interface ExtensionSettings {
  autoLogout: boolean;
  targetUrl: string;
}

export interface LastSyncSummary {
  verifiedAt: string;
  courseCount: number;
  pageCount: number;
  trimesterLabel?: string;
}

export interface ExtensionStorageState {
  syncSession?: ActiveSyncSession | null;
  pendingPayload?: ExtensionSyncPayload | null;
  settings?: ExtensionSettings;
  lastSync?: LastSyncSummary | null;
}

export type RuntimeMessage =
  | { type: 'START_UNITREG_SYNC'; targetUrl?: string; openTab?: boolean; autoStep?: boolean }
  | { type: 'GET_SYNC_SESSION' }
  | { type: 'RECORD_PAGE_HTML'; pageNumber: number; html: string }
  | { type: 'FINISH_SYNC'; trimesterLabel?: string }
  | { type: 'CANCEL_SYNC'; reason?: string }
  | { type: 'GET_PENDING_PAYLOAD' }
  | { type: 'CONFIRM_DELIVERY'; verifiedAt: string }
  | { type: 'GET_STATUS' }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<ExtensionSettings> }
  | { type: 'OPEN_CLASHFREE' };
