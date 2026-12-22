import { isReadableWeekText, parseTimePeriod, parseWeekNumber } from '../bitmask.js';
import type {
  ComponentGroup,
  ComponentType,
  Course,
  ManualCourseDraft,
  ParseResult,
  SlotOption,
} from '../types.js';
import { parseUtarHtmlPages } from './utarHtmlParser.js';

export interface ImporterAdapter {
  id: 'utar-html' | 'json';
  label: string;
  parse(inputs: string[]): ParseResult;
}

export const utarHtmlAdapter: ImporterAdapter = {
  id: 'utar-html',
  label: 'UTAR UnitReg / FGO HTML',
  parse(inputs: string[]): ParseResult {
    return parseUtarHtmlPages(inputs);
  },
};

export const jsonCourseAdapter: ImporterAdapter = {
  id: 'json',
  label: 'ClashFree JSON Catalog',
  parse(inputs: string[]): ParseResult {
    const warnings: string[] = [];
    const courses: Course[] = [];
    let rawRowCount = 0;

    for (const raw of inputs) {
      if (!raw.trim()) continue;
      try {
        const parsed = JSON.parse(raw) as unknown;
        const arr = Array.isArray(parsed)
          ? parsed
          : (parsed as { courses?: unknown }).courses;
        if (!Array.isArray(arr)) {
          warnings.push('JSON input must be an array of courses or { courses: [...] }');
          continue;
        }
        for (const c of arr) {
          const course = c as Course;
          if (course?.code && Array.isArray(course.components)) {
            courses.push(course);
            rawRowCount += course.components.reduce((acc, g) => acc + g.options.length, 0);
          }
        }
      } catch (err) {
        warnings.push(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { courses, warnings, rawRowCount };
  },
};

export const IMPORTER_ADAPTERS: readonly ImporterAdapter[] = [utarHtmlAdapter, jsonCourseAdapter];

export function buildManualCourse(draft: ManualCourseDraft): { course: Course | null; error?: string } {
  const code = draft.code.trim().toUpperCase();
  const name = draft.name.trim();
  if (!code || !name) {
    return { course: null, error: 'Course code and name are required.' };
  }
  if (draft.slots.length === 0) {
    return { course: null, error: 'Add at least one class slot.' };
  }

  const compMap = new Map<string, ComponentGroup>();

  for (let i = 0; i < draft.slots.length; i++) {
    const s = draft.slots[i]!;
    const period = parseTimePeriod(`${s.startTime} - ${s.endTime}`);
    if (!period) {
      return { course: null, error: `Slot #${i + 1}: end time must be after start time, between 07:00 and 22:00.` };
    }
    if (s.weeks.trim() && !isReadableWeekText(s.weeks)) {
      return { course: null, error: `Slot #${i + 1}: couldn't read weeks "${s.weeks.trim()}". Try 1-14 or 1,3,5,7.` };
    }
    const { weekMask, weeksLabel } = parseWeekNumber(s.weeks);
    const componentId = `${code}:${s.type}`;
    const groupLabel = s.group.trim() || `${s.type}${i + 1}`;
    const slotNumber = s.slotNumber.trim() || String(i + 1);
    const optionId = `${componentId}:${groupLabel}#${slotNumber}`;

    let comp = compMap.get(componentId);
    if (!comp) {
      comp = {
        id: componentId,
        courseCode: code,
        courseName: name,
        type: s.type,
        options: [],
      };
      compMap.set(componentId, comp);
    }

    const existing = comp.options.find((o) => o.id === optionId);
    const meeting = {
      day: s.day,
      startSlot: period.startSlot,
      endSlot: period.endSlot,
      weekMask,
      weeksLabel,
      room: s.room.trim() || (s.mode === 'online' ? 'Online' : 'TBA'),
    };

    if (existing) {
      existing.meetings.push(meeting);
    } else {
      const opt: SlotOption = {
        id: optionId,
        courseCode: code,
        courseName: name,
        componentId,
        type: s.type,
        group: groupLabel,
        slotNumber,
        mode: s.mode,
        meetings: [meeting],
      };
      comp.options.push(opt);
    }
  }

  const typeOrder: Record<ComponentType, number> = { L: 0, T: 1, P: 2, OTHER: 3 };
  const components = Array.from(compMap.values()).sort((a, b) => typeOrder[a.type] - typeOrder[b.type]);

  return {
    course: {
      code,
      name,
      creditHours: Math.max(1, Math.min(12, Math.round(draft.creditHours) || 3)),
      components,
      source: 'manual',
    },
  };
}

export function mergeCourseCatalogs(existing: Course[], incoming: Course[]): Course[] {
  const byCode = new Map<string, Course>();
  for (const c of existing) byCode.set(c.code, c);
  for (const c of incoming) byCode.set(c.code, c);
  return Array.from(byCode.values()).sort((a, b) => a.code.localeCompare(b.code));
}
