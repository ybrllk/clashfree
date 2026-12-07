import { DAY_NAMES, formatMeetingTimeRange } from '../bitmask.js';
import type { GroupedTimetable } from '../types.js';

export function generateBiddingChecklist(timetable: GroupedTimetable, title = 'ClashFree Bidding Plan'): string {
  const lines: string[] = [
    `=== ${title} ===`,
    `Score: ${timetable.score.total} pts | Physical Campus Days: ${timetable.score.physicalDayCount} | Gaps: ${timetable.score.totalGapMinutes} min`,
    '',
  ];

  // Group by course code
  const byCourse = new Map<string, typeof timetable.slots>();
  for (const slot of timetable.slots) {
    const list = byCourse.get(slot.courseCode) ?? [];
    list.push(slot);
    byCourse.set(slot.courseCode, list);
  }

  for (const [code, slots] of byCourse.entries()) {
    const courseName = slots[0]?.courseName ?? '';
    lines.push(`[ ] ${code} — ${courseName}`);
    for (const slot of slots) {
      const meetingSummary = slot.meetings
        .map((m) => `${DAY_NAMES[m.day]} ${formatMeetingTimeRange(m)} (${m.weeksLabel}, ${m.room})`)
        .join(' + ');
      const backups = (timetable.equivalentGroups[slot.componentId] ?? [])
        .filter((b) => b.id !== slot.id)
        .map((b) => `${b.group} (#${b.slotNumber})`);

      lines.push(`    • ${slot.type} | Group ${slot.group} | Slot #${slot.slotNumber} | ${slot.mode.toUpperCase()}`);
      lines.push(`      ${meetingSummary}`);
      if (backups.length > 0) {
        lines.push(`      Backup equivalent slots (same time): ${backups.join(', ')}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
