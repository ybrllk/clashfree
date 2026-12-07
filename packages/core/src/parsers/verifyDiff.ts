import type { Course, SlotOption } from '../types.js';

export interface SlotVerificationChange {
  componentId: string;
  courseCode: string;
  previousSlotId: string;
  status: 'removed' | 'time-changed';
  detail: string;
}

export interface VerificationReport {
  verifiedAt: string;
  totalVerifiedCourses: number;
  confirmedSelectedCodes: string[];
  missingSelectedCodes: string[];
  changedPinnedSlots: SlotVerificationChange[];
}

function slotTimeSignature(slot: SlotOption): string {
  return slot.meetings
    .map((m) => `${m.day}:${m.startSlot}-${m.endSlot}:${m.weekMask}`)
    .sort()
    .join('|');
}

/**
 * Compares a student's previously selected courses & pinned slots against a freshly
 * synced live UTAR UnitReg offered-course catalog.
 */
export function diffCatalogAgainstVerified(
  previousCatalog: Course[],
  selectedCourseCodes: string[],
  pinnedSlots: Record<string, string>,
  verifiedCourses: Course[],
  verifiedAt = new Date().toISOString()
): VerificationReport {
  const verifiedByCode = new Map<string, Course>();
  const verifiedSlotsById = new Map<string, SlotOption>();
  const prevSlotsById = new Map<string, SlotOption>();

  for (const c of previousCatalog) {
    for (const comp of c.components) {
      for (const opt of comp.options) {
        prevSlotsById.set(opt.id, opt);
      }
    }
  }

  for (const c of verifiedCourses) {
    verifiedByCode.set(c.code, c);
    for (const comp of c.components) {
      for (const opt of comp.options) {
        verifiedSlotsById.set(opt.id, opt);
      }
    }
  }

  const confirmedSelectedCodes: string[] = [];
  const missingSelectedCodes: string[] = [];

  for (const code of selectedCourseCodes) {
    if (verifiedByCode.has(code)) {
      confirmedSelectedCodes.push(code);
    } else {
      missingSelectedCodes.push(code);
    }
  }

  const changedPinnedSlots: SlotVerificationChange[] = [];
  for (const [componentId, slotId] of Object.entries(pinnedSlots)) {
    const courseCode = componentId.split(':')[0] ?? componentId;
    if (!verifiedByCode.has(courseCode)) continue; // Already flagged in missingSelectedCodes

    const prevSlot = prevSlotsById.get(slotId);
    const verifiedSlot = verifiedSlotsById.get(slotId);

    if (!verifiedSlot) {
      changedPinnedSlots.push({
        componentId,
        courseCode,
        previousSlotId: slotId,
        status: 'removed',
        detail: `Pinned slot ${slotId.split('#')[0]} is no longer offered on UnitReg.`,
      });
    } else if (prevSlot && slotTimeSignature(prevSlot) !== slotTimeSignature(verifiedSlot)) {
      changedPinnedSlots.push({
        componentId,
        courseCode,
        previousSlotId: slotId,
        status: 'time-changed',
        detail: `Pinned slot ${verifiedSlot.group} changed schedule time on UnitReg.`,
      });
    }
  }

  return {
    verifiedAt,
    totalVerifiedCourses: verifiedCourses.length,
    confirmedSelectedCodes,
    missingSelectedCodes,
    changedPinnedSlots,
  };
}
