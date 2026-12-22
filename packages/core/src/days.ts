import type { Course, DayIndex } from './types.js';

/** Monday to Friday, plus Saturday / Sunday when these courses have classes then (or `keep` names them). */
export function teachingDays(courses: readonly Course[], keep: readonly DayIndex[] = []): DayIndex[] {
  const days = new Set<DayIndex>([0, 1, 2, 3, 4, ...keep]);
  for (const course of courses) {
    for (const group of course.components) {
      for (const option of group.options) {
        for (const meeting of option.meetings) days.add(meeting.day);
      }
    }
  }
  return [...days].sort((a, b) => a - b);
}
