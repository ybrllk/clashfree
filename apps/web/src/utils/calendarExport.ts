import { findTrimesterPreset, generateIcsCalendar, type IcsExportableSchedule } from '@clashfree/core';
import { downloadText } from './browser';

export function downloadScheduleIcs(
  schedule: IcsExportableSchedule,
  week1Date: string,
  skipHolidays: boolean,
  calendarName: string,
  filename: string
): void {
  const holidays = skipHolidays ? (findTrimesterPreset(week1Date)?.holidays ?? []) : [];
  const ics = generateIcsCalendar(schedule, week1Date, calendarName, {
    excludeDates: holidays.map((h) => h.date),
  });
  downloadText(ics, filename, 'text/calendar');
}
