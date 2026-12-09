import { useEffect, useRef } from 'react';
import {
  generateIcsCalendar,
  parseShareHash,
  parseUtarHtmlPages,
  type ExtensionSyncPayload,
} from '@clashfree/core';
import { usePlannerStore } from '../store/usePlannerStore';
import type { SolverWorkerRequest, SolverWorkerResponse } from '../workers/solver.worker';

export function useSolverWorker(): void {
  const catalog = usePlannerStore((s) => s.catalog);
  const selectedCourseCodes = usePlannerStore((s) => s.selectedCourseCodes);
  const blockedCells = usePlannerStore((s) => s.blockedCells);
  const pinnedSlots = usePlannerStore((s) => s.pinnedSlots);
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

  // Spin up dedicated solver Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('../workers/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<SolverWorkerResponse>) => {
      const { requestId, result, explanation } = event.data;
      if (requestId !== reqIdRef.current) return; // Discard stale responses
      setSolveOutput(result.timetables, result.stats, explanation);
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, [setSolveOutput]);

  // Dispatch solve jobs on state changes
  useEffect(() => {
    const worker = workerRef.current;
    if (!worker) return;

    const selectedCourses = catalog.filter((c) => selectedCourseCodes.includes(c.code));
    const requestId = ++reqIdRef.current;
    setSolving(true);

    const payload: SolverWorkerRequest = {
      requestId,
      selectedCourses,
      constraints: {
        blockedCells,
        pinnedSlots,
        fullSlots,
        onlineOnlyDays,
      },
      weights,
      friends: showFriendOverlay ? friends : [],
    };
    worker.postMessage(payload);
  }, [
    catalog,
    selectedCourseCodes,
    blockedCells,
    pinnedSlots,
    fullSlots,
    onlineOnlyDays,
    weights,
    friends,
    showFriendOverlay,
    setSolving,
  ]);

  // Listen for Chrome/Edge MV3 Extension readiness & live UnitReg sync payloads
  useEffect(() => {
    if (document.documentElement.dataset.clashfreeExtension === '1') {
      setExtensionDetected(true);
    }
    window.postMessage({ type: 'CLASHFREE_PING_EXTENSION' }, window.location.origin);

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const raw = event.data as { type?: string; version?: number } | undefined;
      if (!raw || typeof raw.type !== 'string') return;

      if (raw.type === 'CLASHFREE_EXTENSION_READY') {
        setExtensionDetected(true);
        return;
      }

      if (raw.type !== 'CLASHFREE_EXTENSION_SYNC' || raw.version !== 1) return;
      const data = raw as ExtensionSyncPayload;

      if (data.courses && data.courses.length > 0) {
        applyVerifiedUnitRegSync(data.courses, data.verifiedAt, data.trimesterLabel);
        showToast(`Verified ${data.courses.length} offered courses from UTAR UnitReg`);
        return;
      }

      if (data.htmlPages && data.htmlPages.length > 0) {
        const parsed = parseUtarHtmlPages(data.htmlPages);
        if (parsed.courses.length > 0) {
          applyVerifiedUnitRegSync(parsed.courses, data.verifiedAt, data.trimesterLabel);
          showToast(`Verified ${parsed.courses.length} offered courses from UTAR UnitReg`);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [applyVerifiedUnitRegSync, setExtensionDetected, showToast]);

  // Auto-detect incoming shared timetable link (#plan=... or #plan=...&ics=YYYY-MM-DD)
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || (!hash.includes('plan=') && !hash.includes('friend='))) return;
    const { friend, icsStartDate } = parseShareHash(hash, 'Shared Timetable');
    if (!friend) return;

    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (icsStartDate) {
      setPendingQrCalendar({ friend, startDate: icsStartDate });
      // Also attempt immediate auto-download (mobile browsers that block unprompted downloads still get 1-tap button in modal)
      try {
        const ics = generateIcsCalendar(friend, icsStartDate, `ClashFree · ${friend.name}`);
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'clashfree-timetable.ics';
        a.click();
        URL.revokeObjectURL(url);
      } catch {
        // Fallback handled by QrCalendarLandingModal button
      }
    } else {
      addFriend(friend);
      showToast(`Added ${friend.name}'s timetable to Friend Overlay`);
    }
  }, [addFriend, setPendingQrCalendar, showToast]);
}
