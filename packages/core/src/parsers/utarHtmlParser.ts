import { parseDay, parseTimePeriod, parseWeekNumber } from '../bitmask.js';
import type {
  ClassMode,
  ComponentGroup,
  ComponentType,
  Course,
  CourseSource,
  Meeting,
  ParseResult,
  SlotOption,
} from '../types.js';

interface RawTableRow {
  id: string;
  cells: string[];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' '));
}

function normalizeComponentType(raw: string): ComponentType {
  const t = raw.trim().toUpperCase();
  if (t === 'L' || t.startsWith('LEC')) return 'L';
  if (t === 'T' || t.startsWith('TUT')) return 'T';
  if (t === 'P' || t.startsWith('PRA') || t.startsWith('LAB')) return 'P';
  return 'OTHER';
}

function normalizeClassMode(raw: string): ClassMode {
  const m = raw.trim().toUpperCase();
  if (m.includes('OTL') || m.includes('ONLINE') || m.includes('VIRTUAL') || m.includes('REMOTE')) {
    return 'online';
  }
  if (m.includes('HYB') || m.includes('BLEND')) {
    return 'hybrid';
  }
  return 'physical';
}

/**
 * Pure-TS resilient HTML table extractor (works identically in Browser, Web Worker, and Node/Vitest).
 * Finds the schedule table by looking for #overviewSector or matching UTAR schedule headers
 * instead of relying on brittle hardcoded table indices.
 */
function extractScheduleRows(html: string): { rows: RawTableRow[]; source: CourseSource } {
  const isOverviewSector = /id\s*=\s*["']?overviewSector["']?/i.test(html);
  const source: CourseSource = isOverviewSector ? 'utar-unitreg' : 'utar-fgo';

  let scope = html;
  if (isOverviewSector) {
    const idx = html.search(/id\s*=\s*["']?overviewSector["']?/i);
    if (idx >= 0) {
      scope = html.slice(idx);
    }
  }

  // Extract all <table> blocks and pick the one(s) containing Day + Time + Week headers
  const tableMatches = scope.match(/<table\b[\s\S]*?<\/table>/gi) ?? [scope];
  const candidateTables = tableMatches.filter((tbl) => {
    const text = stripTags(tbl).toLowerCase();
    return text.includes('day') && text.includes('time') && (text.includes('week') || text.includes('type'));
  });

  const targetHtml = candidateTables.length > 0 ? candidateTables.join('\n') : scope;

  const rows: RawTableRow[] = [];
  const trRegex = /<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(targetHtml)) !== null) {
    const attrs = trMatch[1] ?? '';
    const inner = trMatch[2] ?? '';
    const idMatch = attrs.match(/id\s*=\s*["']([^"']*)["']/i);
    const id = idMatch ? idMatch[1]! : '';

    const cells: string[] = [];
    const cellRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(inner)) !== null) {
      cells.push(stripTags(cellMatch[1] ?? ''));
    }

    if (cells.length > 0) {
      rows.push({ id, cells });
    }
  }

  return { rows, source };
}

function parseSubjectHeader(cellText: string): { code: string; name: string; creditHours: number } | null {
  // Matches formats like:
  // "UCCD2044 - OBJECT-ORIENTED PROGRAMMING [4.00]"
  // "UECS2053 - DATA STRUCTURES AND ALGORITHMS [3]"
  // "UCCD2044 - OBJECT-ORIENTED PROGRAMMING"
  const match = cellText.match(/^([A-Z]{2,5}\d{3,5}[A-Z]?)\s*[-–—]\s*(.+?)(?:\s*\[\s*([\d.]+)\s*\])?$/i);
  if (!match) return null;

  const code = match[1]!.toUpperCase().trim();
  const name = match[2]!.trim();
  const parsedCr = match[3] ? Math.round(parseFloat(match[3])) : parseInt(code.slice(-1), 10);
  const creditHours = !Number.isNaN(parsedCr) && parsedCr > 0 && parsedCr <= 12 ? parsedCr : 3;

  return { code, name, creditHours };
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.join(' ').toLowerCase();
  return joined.includes('day') && joined.includes('time') && joined.includes('type');
}

/**
 * Parse one or more UTAR UnitReg (`masterSchedule.jsp`) or FGO HTML pages into canonical Courses.
 */
export function parseUtarHtmlPages(htmlPages: string[]): ParseResult {
  const warnings: string[] = [];
  let rawRowCount = 0;

  const courseMap = new Map<string, { code: string; name: string; creditHours: number; source: CourseSource }>();
  // Map slotKey -> SlotOption (so subRow sessions merge cleanly into meetings[])
  const slotMap = new Map<string, SlotOption>();

  for (let pageIdx = 0; pageIdx < htmlPages.length; pageIdx++) {
    const html = htmlPages[pageIdx];
    if (!html || !html.trim()) continue;

    const { rows, source } = extractScheduleRows(html);
    let currentCourse: { code: string; name: string; creditHours: number } | null = null;
    let lastSlotKey: string | null = null;

    for (const row of rows) {
      const { id, cells } = row;
      if (isHeaderRow(cells)) continue;

      // Subject title header row (1 cell or 4 cells in UnitReg / FGO)
      if (cells.length === 1 || cells.length === 4) {
        const parsed = parseSubjectHeader(cells[0] ?? '');
        if (parsed) {
          currentCourse = parsed;
          lastSlotKey = null;
          if (!courseMap.has(parsed.code)) {
            courseMap.set(parsed.code, { ...parsed, source });
          }
          continue;
        }
      }

      if (!currentCourse) continue;

      const isSubRow = id.toLowerCase().includes('subrow') || cells.length <= 6;

      let slotNumber = '';
      let typeRaw = '';
      let group = '';
      let modeRaw = '';
      let classSize = '';
      let dayRaw = '';
      let timeRaw = '';
      let weekRaw = '';
      let room = '';
      let remark = '';

      if (isSubRow && lastSlotKey && slotMap.has(lastSlotKey)) {
        // Continuation row (Day, Time, Hour, Week, Room, [Remark])
        // Handles both 5-cell and 6-cell subRow layouts
        const dayIdx = cells.findIndex((c) => parseDay(c) !== null);
        if (dayIdx === -1) {
          warnings.push(`Page ${pageIdx + 1}: skipped unrecognized subRow for ${currentCourse.code}`);
          continue;
        }
        dayRaw = cells[dayIdx] ?? '';
        timeRaw = cells[dayIdx + 1] ?? '';
        // cells[dayIdx + 2] is Hour
        weekRaw = cells[dayIdx + 3] ?? '';
        room = cells[dayIdx + 4] ?? '';
        remark = cells[dayIdx + 5] ?? '';

        const day = parseDay(dayRaw);
        const period = parseTimePeriod(timeRaw);
        if (day === null || !period) {
          warnings.push(`Page ${pageIdx + 1}: invalid subRow time/day ("${dayRaw} ${timeRaw}") in ${currentCourse.code}`);
          continue;
        }

        const { weekMask, weeksLabel } = parseWeekNumber(weekRaw);
        const parentSlot = slotMap.get(lastSlotKey)!;
        const meeting: Meeting = {
          day,
          startSlot: period.startSlot,
          endSlot: period.endSlot,
          weekMask,
          weeksLabel,
          room: room || 'TBA',
        };

        // Avoid exact duplicate meetings if user pasted overlapping pages
        const dup = parentSlot.meetings.some(
          (m) =>
            m.day === meeting.day &&
            m.startSlot === meeting.startSlot &&
            m.endSlot === meeting.endSlot &&
            m.weekMask === meeting.weekMask &&
            m.room === meeting.room
        );
        if (!dup) {
          parentSlot.meetings.push(meeting);
          rawRowCount++;
        }
        continue;
      }

      // Standard full row:
      // 11 cols (UnitReg v2 / FGO v2): [No, Type, Group, ClassMode, ClassSize, Day, Time, Hour, Week, Room, Remark]
      // 10 cols (without ClassMode or without Remark): detect by finding Day column
      const dayIdx = cells.findIndex((c) => parseDay(c) !== null);
      if (dayIdx < 3) {
        continue;
      }

      slotNumber = (cells[0] ?? '').replace(/[^\dA-Za-z-]/g, '').trim() || String(rawRowCount + 1);
      typeRaw = cells[1] ?? '';
      group = cells[2] ?? '1';

      // Scan columns between group and day dynamically (handles optional ClassMode, ClassSize, Lecturer columns)
      for (let k = 3; k < dayIdx; k++) {
        const val = (cells[k] ?? '').trim();
        if (/^(f2f|otl|online|physical|hybrid|blended)/i.test(val)) {
          modeRaw = val;
        } else if (/^\d{1,4}$/.test(val)) {
          classSize = val;
        }
      }

      dayRaw = cells[dayIdx] ?? '';
      timeRaw = cells[dayIdx + 1] ?? '';
      // cells[dayIdx + 2] is Hour
      weekRaw = cells[dayIdx + 3] ?? '';
      room = cells[dayIdx + 4] ?? '';
      remark = cells[dayIdx + 5] ?? '';

      const day = parseDay(dayRaw);
      const period = parseTimePeriod(timeRaw);
      if (day === null || !period) {
        warnings.push(`Page ${pageIdx + 1}: could not parse "${dayRaw} / ${timeRaw}" for ${currentCourse.code}`);
        continue;
      }

      const type = normalizeComponentType(typeRaw);
      const mode = normalizeClassMode(modeRaw || (room.toUpperCase().includes('OTL') ? 'OTL' : 'F2F'));
      const { weekMask, weeksLabel } = parseWeekNumber(weekRaw);
      const componentId = `${currentCourse.code}:${type}`;
      const normalizedGroup = group.toUpperCase().startsWith(type) ? group.toUpperCase() : `${type}${group}`;
      const slotKey = `${componentId}:${normalizedGroup}#${slotNumber}`;

      const meeting: Meeting = {
        day,
        startSlot: period.startSlot,
        endSlot: period.endSlot,
        weekMask,
        weeksLabel,
        room: room || (mode === 'online' ? 'Online' : 'TBA'),
      };

      const existing = slotMap.get(slotKey);
      if (existing) {
        const dup = existing.meetings.some(
          (m) =>
            m.day === meeting.day &&
            m.startSlot === meeting.startSlot &&
            m.endSlot === meeting.endSlot &&
            m.weekMask === meeting.weekMask
        );
        if (!dup) existing.meetings.push(meeting);
      } else {
        slotMap.set(slotKey, {
          id: slotKey,
          courseCode: currentCourse.code,
          courseName: currentCourse.name,
          componentId,
          type,
          group: normalizedGroup,
          slotNumber,
          classSize: classSize || undefined,
          mode,
          remark: remark || undefined,
          meetings: [meeting],
        });
      }

      lastSlotKey = slotKey;
      rawRowCount++;
    }
  }

  // Assemble Courses -> ComponentGroups -> SlotOptions
  const courses: Course[] = [];
  for (const meta of courseMap.values()) {
    const groupMap = new Map<string, ComponentGroup>();
    for (const slot of slotMap.values()) {
      if (slot.courseCode !== meta.code) continue;
      let comp = groupMap.get(slot.componentId);
      if (!comp) {
        comp = {
          id: slot.componentId,
          courseCode: meta.code,
          courseName: meta.name,
          type: slot.type,
          options: [],
        };
        groupMap.set(slot.componentId, comp);
      }
      comp.options.push(slot);
    }

    const typeOrder: Record<ComponentType, number> = { L: 0, T: 1, P: 2, OTHER: 3 };
    const components = Array.from(groupMap.values()).sort(
      (a, b) => typeOrder[a.type] - typeOrder[b.type]
    );

    if (components.length > 0) {
      courses.push({
        code: meta.code,
        name: meta.name,
        creditHours: meta.creditHours,
        components,
        source: meta.source,
      });
    }
  }

  return { courses, warnings, rawRowCount };
}

export function parseUtarHtml(html: string): ParseResult {
  return parseUtarHtmlPages([html]);
}
