import { describe, expect, it } from 'vitest';
import { UTAR_DEMO_COURSES } from '../demo/utarDemoData.js';
import { diffCatalogAgainstVerified } from '../parsers/verifyDiff.js';

describe('live UnitReg course-offering verification diff', () => {
  it('detects confirmed courses, missing (not offered) courses, and removed pinned slots', () => {
    // Simulate UnitReg offering only UCCD2044 (without P4) and UECS2053, dropping MPU3123
    const oop = structuredClone(UTAR_DEMO_COURSES.find((c) => c.code === 'UCCD2044')!);
    const oopP = oop.components.find((g) => g.type === 'P')!;
    const removedSlot = oopP.options.pop()!; // Remove P4
    const ds = structuredClone(UTAR_DEMO_COURSES.find((c) => c.code === 'UECS2053')!);

    const report = diffCatalogAgainstVerified(
      UTAR_DEMO_COURSES,
      ['UCCD2044', 'UECS2053', 'MPU3123'],
      { [removedSlot.componentId]: removedSlot.id },
      [oop, ds],
      '2027-01-10T08:00:00Z'
    );

    expect(report.confirmedSelectedCodes).toEqual(['UCCD2044', 'UECS2053']);
    expect(report.missingSelectedCodes).toEqual(['MPU3123']);
    expect(report.changedPinnedSlots).toHaveLength(1);
    expect(report.changedPinnedSlots[0]!.status).toBe('removed');
    expect(report.changedPinnedSlots[0]!.previousSlotId).toBe(removedSlot.id);
  });
});
