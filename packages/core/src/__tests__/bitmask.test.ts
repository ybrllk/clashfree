import { describe, expect, it } from 'vitest';
import {
  formatSlotTime,
  formatWeekMask,
  meetingsClash,
  parseDay,
  parseTimePeriod,
  parseWeekNumber,
  timeRangeToMask,
} from '../bitmask.js';

describe('bitmask & time/week utilities', () => {
  it('parses UTAR 12-hour and 24-hour time ranges into 30-min slot indices', () => {
    expect(parseTimePeriod('08:00 AM - 10:00 AM')).toEqual({ startSlot: 2, endSlot: 6 });
    expect(parseTimePeriod('12:00 PM - 02:00 PM')).toEqual({ startSlot: 10, endSlot: 14 });
    expect(parseTimePeriod('2:30 PM - 4:00 PM')).toEqual({ startSlot: 15, endSlot: 18 });
    expect(parseTimePeriod('14:00 - 16:00')).toEqual({ startSlot: 14, endSlot: 18 });
    expect(formatSlotTime(2)).toBe('08:00');
    expect(formatSlotTime(15, true)).toBe('2:30 PM');
  });

  it('parses UTAR week expressions accurately', () => {
    expect(parseWeekNumber('1-14')).toEqual({ weekMask: 0x3fff, weeksLabel: 'W1–14' });
    expect(parseWeekNumber('1,3,5,7,9,11,13')).toEqual({ weekMask: 0x1555, weeksLabel: 'Odd W' });
    expect(parseWeekNumber('2,4,6,8,10,12,14')).toEqual({ weekMask: 0x2aaa, weeksLabel: 'Even W' });
    expect(parseWeekNumber('1-7')).toEqual({ weekMask: 0x007f, weeksLabel: 'W1–7' });
    expect(parseWeekNumber('8-14')).toEqual({ weekMask: 0x3f80, weeksLabel: 'W8–14' });
    expect(formatWeekMask(parseWeekNumber('1-3,6,8-10').weekMask)).toBe('W1–3,6,8–10');
  });

  it('allows odd-week and even-week meetings at the exact same day & hour (zero false positives)', () => {
    const oddLab = {
      day: 1 as const,
      startSlot: 6,
      endSlot: 10,
      weekMask: parseWeekNumber('1,3,5,7,9,11,13').weekMask,
      weeksLabel: 'Odd W',
      room: 'Lab 2A',
    };
    const evenTut = {
      day: 1 as const,
      startSlot: 6,
      endSlot: 10,
      weekMask: parseWeekNumber('2,4,6,8,10,12,14').weekMask,
      weeksLabel: 'Even W',
      room: 'KB514',
    };
    expect(meetingsClash(oddLab, evenTut)).toBe(false);
  });

  it('detects true clash when both time and at least one week overlap', () => {
    const m1 = {
      day: 1 as const,
      startSlot: 6,
      endSlot: 10,
      weekMask: parseWeekNumber('1,3,5,7').weekMask,
      weeksLabel: 'W1,3,5,7',
      room: 'Lab 2A',
    };
    const m2 = {
      day: 1 as const,
      startSlot: 8,
      endSlot: 12,
      weekMask: parseWeekNumber('5-8').weekMask,
      weeksLabel: 'W5–8',
      room: 'KB514',
    };
    expect(meetingsClash(m1, m2)).toBe(true);
  });

  it('treats back-to-back meetings as non-clashing and parses day variants', () => {
    expect(timeRangeToMask(2, 6) & timeRangeToMask(6, 10)).toBe(0);
    expect(parseDay('Mon')).toBe(0);
    expect(parseDay('Thursday')).toBe(3);
    expect(parseDay('Fri.')).toBe(4);
  });
});
