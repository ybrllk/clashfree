import { describe, expect, it } from 'vitest';
import { detectReferencedPages } from '@clashfree/core';
import {
  detectUnitRegBlockReason,
  extractTrimesterLabel,
  hasNextUnitRegPage,
} from '../pagination.js';

describe('UTAR UnitReg pagination & schedule detection', () => {
  it('detects all referenced pages via changePage() and reqCPage links', () => {
    const page1 = `
      <div id=overviewSector><table><tr><td>Day</td><td>Time</td><td>Week</td></tr></table></div>
      <a href="javascript:changePage('2')">2</a>
      <a href="javascript:changePage('3')">3</a>
      <a href="javascript:changePage('4')">4</a>
    `;
    expect(detectReferencedPages(page1)).toEqual([1, 2, 3, 4]);
    expect(hasNextUnitRegPage(page1, 1)).toBe(true);
    expect(hasNextUnitRegPage(page1, 3)).toBe(true);
    expect(hasNextUnitRegPage(page1, 4)).toBe(false);
  });

  it('extracts trimester label when present', () => {
    expect(extractTrimesterLabel('<h3>Session: Jan 2027</h3>')).toBe('UTAR UnitReg · Jan 2027');
  });

  it('never blocks syncing when a schedule table exists (quoted or unquoted), even if navbar mentions Academic Advisor', () => {
    const validWithNav = `<nav><a>Academic Advisor Consultation</a></nav><div id=overviewSector><table><tr><td>Day</td><td>Time</td><td>Week</td></tr></table></div>`;
    expect(detectUnitRegBlockReason(validWithNav)).toBeNull();

    const emptyPage = `<div><p>Portal maintenance</p></div>`;
    expect(detectUnitRegBlockReason(emptyPage)).not.toBeNull();
  });
});
