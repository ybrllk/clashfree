export interface LaneSpan {
  startSlot: number;
  endSlot: number;
}

export interface LanePlacement<T> {
  item: T;
  laneIdx: number;
  laneCount: number;
}

/**
 * Side-by-side lane layout for one day column. Blocks that overlap directly or through a chain
 * (A–B–C) share one lane count, so capsules of odd/even-week classes never cover each other.
 */
export function layoutLanes<T>(items: readonly T[], spanOf: (item: T) => LaneSpan): Array<LanePlacement<T>> {
  const sorted = items
    .map((item) => ({ item, span: spanOf(item) }))
    .sort((a, b) => a.span.startSlot - b.span.startSlot || b.span.endSlot - a.span.endSlot);

  const out: Array<LanePlacement<T>> = [];
  let cluster: Array<LanePlacement<T>> = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = (): void => {
    for (const p of cluster) p.laneCount = laneEnds.length;
    out.push(...cluster);
    cluster = [];
    laneEnds = [];
  };

  for (const { item, span } of sorted) {
    if (span.startSlot >= clusterEnd) flush();
    let laneIdx = laneEnds.findIndex((end) => end <= span.startSlot);
    if (laneIdx === -1) laneIdx = laneEnds.length;
    laneEnds[laneIdx] = span.endSlot;
    clusterEnd = cluster.length === 0 ? span.endSlot : Math.max(clusterEnd, span.endSlot);
    cluster.push({ item, laneIdx, laneCount: 1 });
  }
  flush();
  return out;
}
