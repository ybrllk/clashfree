import { describe, expect, it } from 'vitest';
import {
  detectUnitRegBlockReason,
  extractTrimesterLabel,
  hasNextUnitRegPage,
} from '../pagination.js';

describe('UTAR UnitReg pagination & eligibility detection', () => {
  it('detects next page via changePage("2") and stops at last page', () => {
    const page1 = `<div id="overviewSector"><table><tr><td>Day</td><td>Time</td><td>Week</td></tr></table><a onclick="changePage('2')">2</a></div>`;
    expect(hasNextUnitRegPage(page1, 1)).toBe(true);
    expect(hasNextUnitRegPage(page1, 2)).toBe(false);
  });

  it('extracts trimester label when present', () => {
    expect(extractTrimesterLabel('<h3>Session: Jan 2027</h3>')).toBe('UTAR UnitReg · Jan 2027');
  });

  it('detects Academic Advisor / closed preview errors cleanly', () => {
    expect(detectUnitRegBlockReason('<p>You have not met your Academic Advisor.</p>')).toContain(
      'Academic Advisor'
    );
    expect(
      detectUnitRegBlockReason('<div id="overviewSector"><table><tr><td>Day</td></tr></table></div>')
    ).toBeNull();
  });
});
