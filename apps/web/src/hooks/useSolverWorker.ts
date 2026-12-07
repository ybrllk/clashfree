import { useEffect, useRef } from 'react';
import {
  decodeTokenToFriendTimetable,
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
  const importCourses = usePlannerStore((s) => s.importCourses);
  const markExtensionSynced = usePlannerStore((s) => s.markExtensionSynced);
  const addFriend = usePlannerStore((s) => s.addFriend);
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

  // Listen for Milestone 2 Chrome/Edge MV3 Extension bridge messages
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as ExtensionSyncPayload | undefined;
      if (!data || data.type !== 'CLASHFREE_EXTENSION_SYNC' || data.version !== 1) return;

      if (data.courses && data.courses.length > 0) {
        importCourses(data.courses, true, true);
        markExtensionSynced(data.verifiedAt, data.trimesterLabel);
        showToast(`Synced ${data.courses.length} verified courses from UTAR UnitReg`);
        return;
      }

      if (data.htmlPages && data.htmlPages.length > 0) {
        const parsed = parseUtarHtmlPages(data.htmlPages);
        if (parsed.courses.length > 0) {
          importCourses(parsed.courses, true, true);
          markExtensionSynced(data.verifiedAt, data.trimesterLabel);
          showToast(`Synced ${parsed.courses.length} verified courses from UTAR UnitReg`);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [importCourses, markExtensionSynced, showToast]);

  // Auto-detect incoming shared timetable link in URL hash (#plan=... or #friend=...)
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || (!hash.includes('plan=') && !hash.includes('friend='))) return;
    const { friend } = decodeTokenToFriendTimetable(hash, 'Shared Friend');
    if (friend) {
      addFriend(friend);
      showToast(`Added ${friend.name}'s timetable to Friend Overlay`);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [addFriend, showToast]);
}
