import { useEffect, useRef } from 'react';
import { parseShareHash, parseUtarHtmlPages, type ExtensionSyncPayload } from '@clashfree/core';
import { usePlannerStore } from '../store/usePlannerStore';
import { downloadScheduleIcs } from '../utils/calendarExport';
import type { SolverWorkerRequest, SolverWorkerResponse } from '../workers/solver.worker';

export function useSolverWorker(): void {
  const catalog = usePlannerStore((s) => s.catalog);
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const blockedCells = usePlannerStore((s) => s.blockedCells);
  const pinnedSlots = usePlannerStore((s) => s.pinnedSlots);
  const registeredSlots = usePlannerStore((s) => s.registeredSlots);
  const fullSlots = usePlannerStore((s) => s.fullSlots);
  const onlineOnlyDays = usePlannerStore((s) => s.onlineOnlyDays);
  const weights = usePlannerStore((s) => s.weights);
  const friends = usePlannerStore((s) => s.friends);
  const showFriendOverlay = usePlannerStore((s) => s.showFriendOverlay);
  const setSolving = usePlannerStore((s) => s.setSolving);
  const setSolveOutput = usePlannerStore((s) => s.setSolveOutput);
  const applyVerifiedUnitRegSync = usePlannerStore((s) => s.applyVerifiedUnitRegSync);
  const setExtensionDetected = usePlannerStore((s) => s.setExtensionDetected);
  const addFriend = usePlannerStore((s) => s.addFriend);
  const setPendingQrCalendar = usePlannerStore((s) => s.setPendingQrCalendar);
  const showToast = usePlannerStore((s) => s.showToast);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  // One job runs at a time and only the newest waits, so dragging a slider never builds a backlog
  const busyRef = useRef(false);
  const queuedRef = useRef<SolverWorkerRequest | null>(null);

  // Spin up dedicated solver Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('../workers/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    busyRef.current = false;

    const runQueued = (): void => {
      const next = queuedRef.current;
      queuedRef.current = null;
      busyRef.current = next !== null;
      if (next) worker.postMessage(next);
    };

    worker.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
      const { requestId, result, explanation } = event.data;
      if (requestId === reqIdRef.current) {
        setSolveOutput(result.timetables, result.stats, explanation);
      }
      runQueued();
    };
    worker.onerror = () => {
      setSolving(false);
      showToast('Something went wrong while solving. Try reloading the page.');
      runQueued();
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [setSolveOutput, setSolving, showToast]);

  // Dispatch solve jobs on state changes
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;

    const selected = new Set(selectedCourseCodes);
    const payload: SolverWorkerRequest = {
      requestId: ++reqIdRef.current,
      selectedCourses: catalog.filter((c) => selected.has(c.code)),
      constraints: {
        blockedCells,
        pinnedSlots,
        fullSlots,
        onlineOnlyDays,
        registeredComponents: Object.keys(registeredSlots),
      },
      weights,
      friends: showFriendOverlay ? friends : [],
    };
    setSolving(true);
    if (busyRef.current) {
      queuedRef.current = payload;
    } else {
      busyRef.current = true;
      worker.postMessage(payload);
    }
  }, [
    catalog,
    selectedCourseCodes,
    blockedCells,
    pinnedSlots,
    registeredSlots,
    fullSlots,
    onlineOnlyDays,
    weights,
    friends,
    showFriendOverlay,
    setSolving,
  ]);

  // Listen for Chrome/Edge MV3 Extension readiness & live UnitReg sync payloads
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const raw = event.data as { type?: string; version?: number } | undefined;
      if (!raw || typeof raw.type !== 'string') return;

      if (raw.type === 'CLASHFREE_EXTENSION_READY') {
        setExtensionDetected(true);
        // Tells the extension it can hand over a sync that finished while this tab was opening
        window.postMessage({ type: 'CLASHFREE_APP_READY' }, window.location.origin);
        return;
      }

      if (raw.type !== 'CLASHFREE_EXTENSION_SYNC' || raw.version !== 1) return;
      const data = raw as ExtensionSyncPayload;
      const courses = data.courses?.length ? data.courses : parseUtarHtmlPages(data.htmlPages ?? []).courses;
      if (courses.length === 0 || data.verifiedAt === usePlannerStore.getState().lastExtensionSyncAt) return;

      applyVerifiedUnitRegSync(courses, data.verifiedAt, data.trimesterLabel);
      showToast(
        usePlannerStore.getState().selectedCourseCodes.length > 0
          ? `Verified ${courses.length} offered courses from UTAR UnitReg`
          : `${courses.length} courses loaded. Search and tick the ones you're taking`
      );
    };

    window.addEventListener('message', handleMessage);
    if (document.documentElement.dataset.clashfreeExtension === '1') {
      setExtensionDetected(true);
    }
    window.postMessage({ type: 'CLASHFREE_PING_EXTENSION' }, window.location.origin);
    return () => window.removeEventListener('message', handleMessage);
  }, [applyVerifiedUnitRegSync, setExtensionDetected, showToast]);

  // Auto-detect incoming shared timetable link (#plan=... or #plan=...&ics=YYYY-MM-DD),
  // both on load and when a link is pasted into a tab that already has ClashFree open
  useEffect(() => {
    const consumeHash = (): void => {
      const hash = window.location.hash;
      if (!hash.includes('plan=') && !hash.includes('friend=')) return;
      const { friend, icsStartDate, skipHolidays, error } = parseShareHash(hash, 'Shared Timetable');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (!friend) {
        showToast(error ?? 'This share link could not be read.');
        return;
      }

      if (icsStartDate) {
        setPendingQrCalendar({ friend, startDate: icsStartDate, skipHolidays });
        // Also attempt an immediate download (browsers that block it still get the 1-tap button in the modal)
        try {
          downloadScheduleIcs(friend, icsStartDate, skipHolidays, `ClashFree · ${friend.name}`, 'clashfree-timetable.ics');
        } catch {
          // Fallback handled by QrCalendarLandingModal button
        }
      } else {
        addFriend(friend);
        showToast(`Added ${friend.name}'s timetable to Friend Overlay`);
      }
    };
    consumeHash();
    window.addEventListener('hashchange', consumeHash);
    return () => window.removeEventListener('hashchange', consumeHash);
  }, [addFriend, setPendingQrCalendar, showToast]);
}
