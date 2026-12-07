import { describe, expect, it } from 'vitest';
import {
  detectUnitRegBlockReason,
  extractTrimesterLabel,
  hasNextUnitRegPage,
} from '../pagination.js';

describe('UTAR UnitReg pagination & schedule detection', () => {
  it('detects next page via changePage("2") and stops at last page', () => {
    const page1 = `<div id="overviewSector"><table><tr><td>Day</td><td>Time</td><td>Week</td></tr></table><a onclick="changePage('2')">2</a></div>`;
    expect(hasNextUnitRegPage(page1, 1)).toBe(true);
    expect(hasNextUnitRegPage(page1, 2)).toBe(false);
  });

  it('extracts trimester label when present', () => {
    expect(extractTrimesterLabel('<h3>Session: Jan 2027</h3>')).toBe('UTAR UnitReg · Jan 2027');
  });

  it('never blocks syncing when a schedule table exists, even if navbar mentions Academic Advisor', () => {
    const validWithNav = `<nav><a>Academic Advisor Consultation</a></nav><div id="overviewSector"><table><tr><td>Day</td><td>Time</td><td>Week</td></tr></table></div>`;
    expect(detectUnitRegBlockReason(validWithNav)).toBeNull();

    const emptyPage = `<div><p>Portal maintenance</p></div>`;
    expect(detectUnitRegBlockReason(emptyPage)).not.toBeNull();
  });
});
