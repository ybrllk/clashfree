import { isReadableWeekText, parseDay, parseTimePeriod, parseWeekNumber } from '../bitmask.js';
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

function stripNestedTables(html: string): string {
  // Remove nested <table>...</table> blocks (e.g. UTAR "Additional Information *Subject to Change" cost tables)
  let out = '';
  let depth = 0;
  const tagRegex = /<\/?table\b[^>]*>/gi;
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(html)) !== null) {
    if (depth === 0) {
      out += html.slice(lastIdx, m.index);
    }
    if (m[0].startsWith('</')) {
      depth = Math.max(0, depth - 1);
    } else {
      depth++;
    }
    lastIdx = tagRegex.lastIndex;
  }
  if (depth === 0) {
    out += html.slice(lastIdx);
  }
  return out;
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    stripNestedTables(html)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
  );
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
 * Finds balanced top-level <table>...</table> blocks using a proper nesting counter
 * so nested tables inside cells (like UTAR "*Subject to Change" Additional Info tables)
 * NEVER truncate the outer schedule table!
 */
function extractBalancedTables(html: string): string[] {
  const tables: string[] = [];
  const tagRegex = /<\/?table\b[^>]*>/gi;
  let depth = 0;
  let startIdx = -1;
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(html)) !== null) {
    const isClose = m[0].startsWith('</');
    if (!isClose) {
      if (depth === 0) startIdx = m.index;
      depth++;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && startIdx >= 0) {
        tables.push(html.slice(startIdx, tagRegex.lastIndex));
        startIdx = -1;
      }
    }
  }

  // Fallback if an unclosed outer table was pasted
  if (tables.length === 0 && startIdx >= 0) {
    tables.push(html.slice(startIdx));
  }
  return tables;
}

/**
 * Extracts ONLY direct top-level <tr> rows and direct top-level <td>/<th> cells of a <table>,
 * cleanly ignoring rows/cells belonging to nested inner <table> elements.
 */
function parseDirectTableRows(tableHtml: string): RawTableRow[] {
  const rows: RawTableRow[] = [];
  const tokenRegex = /<\/?(?:table|tr|td|th)\b([^>]*)>/gi;

  let tableDepth = 0;
  let inOuterTr = false;
  let currentTrId = '';
  let currentCells: string[] = [];
  let inOuterCell = false;
  let cellContentStart = -1;

  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(tableHtml)) !== null) {
    const rawTag = m[0];
    const isClose = rawTag.startsWith('</');
    const tagName = rawTag.slice(isClose ? 2 : 1).match(/^[a-z]+/i)?.[0]?.toLowerCase() ?? '';
    const attrs = m[1] ?? '';

    if (tagName === 'table') {
      if (!isClose) {
        tableDepth++;
      } else {
        tableDepth = Math.max(0, tableDepth - 1);
      }
      continue;
    }

    // Only pay attention to <tr> and <td>/<th> directly inside the outer table (tableDepth === 1)
    if (tableDepth !== 1) continue;

    if (tagName === 'tr') {
      if (!isClose) {
        // Close any implicitly unclosed previous cell/row (common in legacy JSP HTML)
        if (inOuterCell && cellContentStart >= 0) {
          currentCells.push(stripTags(tableHtml.slice(cellContentStart, m.index)));
          inOuterCell = false;
          cellContentStart = -1;
        }
        if (inOuterTr && currentCells.length > 0) {
          rows.push({ id: currentTrId, cells: currentCells });
        }
        inOuterTr = true;
        currentCells = [];
        const idMatch = attrs.match(/id\s*=\s*["']?([^"'\s>]+)/i);
        currentTrId = idMatch ? idMatch[1]! : '';
      } else {
        if (inOuterCell && cellContentStart >= 0) {
          currentCells.push(stripTags(tableHtml.slice(cellContentStart, m.index)));
          inOuterCell = false;
          cellContentStart = -1;
        }
        if (inOuterTr && currentCells.length > 0) {
          rows.push({ id: currentTrId, cells: currentCells });
        }
        inOuterTr = false;
        currentTrId = '';
        currentCells = [];
      }
      continue;
    }

    if ((tagName === 'td' || tagName === 'th') && inOuterTr) {
      if (!isClose) {
        if (inOuterCell && cellContentStart >= 0) {
          currentCells.push(stripTags(tableHtml.slice(cellContentStart, m.index)));
        }
        inOuterCell = true;
        cellContentStart = tokenRegex.lastIndex;
      } else if (inOuterCell && cellContentStart >= 0) {
        currentCells.push(stripTags(tableHtml.slice(cellContentStart, m.index)));
        inOuterCell = false;
        cellContentStart = -1;
      }
    }
  }

  // Flush final unclosed row if any
  if (inOuterCell && cellContentStart >= 0) {
    currentCells.push(stripTags(tableHtml.slice(cellContentStart)));
  }
  if (inOuterTr && currentCells.length > 0) {
    rows.push({ id: currentTrId, cells: currentCells });
  }

  return rows;
}

/**
 * Pure-TS nesting-aware HTML table extractor (works identically in Browser, Service Worker, and Node/Vitest).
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

  // Extract balanced tables; if outer wrapper tables contain inner tables (like full UnitReg page),
  // recursively search until we find the specific table whose direct rows have Day + Time + Week headers.
  const allRows: RawTableRow[] = [];

  const collectScheduleTables = (fragment: string, isScheduleTable: (rows: RawTableRow[]) => boolean): void => {
    const tables = extractBalancedTables(fragment);
    for (const tbl of tables) {
      const directRows = parseDirectTableRows(tbl);
      if (isScheduleTable(directRows)) {
        allRows.push(...directRows);
      } else {
        // Check nested tables inside layout wrappers (e.g., full UnitReg page layout tables)
        const innerStart = tbl.indexOf('>') + 1;
        const innerEnd = tbl.lastIndexOf('</');
        if (innerStart > 0 && innerEnd > innerStart) {
          collectScheduleTables(tbl.slice(innerStart, innerEnd), isScheduleTable);
        }
      }
    }
  };

  collectScheduleTables(scope, (rows) => rows.some((r) => isHeaderRow(r.cells)));

  // Only some rows were copied, without the heading row: recognize the table by its content
  if (allRows.length === 0) {
    collectScheduleTables(
      scope,
      (rows) => rows.some((r) => r.cells.length <= 4 && parseSubjectHeader(r.cells[0] ?? '')) && rows.some((r) => isClassRow(r.cells))
    );
  }

  // Fallback if user pasted raw <tr> rows without a surrounding <table>
  if (allRows.length === 0) {
    allRows.push(...parseDirectTableRows(`<table>${scope}</table>`));
  }

  return { rows: allRows, source };
}

function parseSubjectHeader(cellText: string): { code: string; name: string; creditHours: number } | null {
  // Matches formats including trailing "Additional Information *Subject to Change":
  // "UCCD2044 - OBJECT-ORIENTED PROGRAMMING [4.00]"
  // "UALJ2013 - INTRODUCTION TO JAPANESE [3.00] Additional Information *Subject to Change"
  // "MPU32013 - BAHASA KEBANGSAAN A [3.00]"
  // Text after the [credits] bracket, whatever it says, is never part of the name
  const match = cellText.match(
    /^([A-Z]{2,5}\d{3,5}[A-Z]?)\s*[-–—:]\s*(.+?)\s*(?:\[\s*(\d+(?:\.\d+)?)\s*\].*)?$/i
  );
  if (!match) return null;

  const code = match[1]!.toUpperCase().trim();
  const name = match[2]!.replace(/\s*(?:\bAdditional\s+Information\b|\*).*$/i, '').trim();
  if (!name) return null;

  const parsedCr = match[3] ? Math.round(parseFloat(match[3])) : parseInt(code.slice(-1), 10);
  const creditHours = !Number.isNaN(parsedCr) && parsedCr > 0 && parsedCr <= 12 ? parsedCr : 3;

  return { code, name, creditHours };
}

const COURSE_CODE_START = /^[A-Z]{2,5}\d{3,5}[A-Z]?\b/i;

function isHeaderRow(cells: string[]): boolean {
  if (cells.length < 6) return false;
  const joined = cells.join(' ').toLowerCase();
  return joined.includes('day') && joined.includes('time') && (joined.includes('type') || joined.includes('week'));
}

/** A row holding a day next to a time */
function isClassRow(cells: string[]): boolean {
  return cells.some((c, i) => parseDay(c) !== null && parseTimePeriod(cells[i + 1] ?? '') !== null);
}

/**
 * Parse one or more UTAR UnitReg (`masterSchedule.jsp`) or FGO HTML pages into canonical Courses.
 */
export function parseUtarHtmlPages(htmlPages: string[]): ParseResult {
  const warnings: string[] = [];
  let rawRowCount = 0;

  const courseMap = new Map<string, { code: string; name: string; creditHours: number; source: CourseSource }>();
  const slotMap = new Map<string, SlotOption>();

  for (let pageIdx = 0; pageIdx < htmlPages.length; pageIdx++) {
    const html = htmlPages[pageIdx];
    if (!html || !html.trim()) continue;

    const { rows, source } = extractScheduleRows(html);
    let currentCourse: { code: string; name: string; creditHours: number } | null = null;
    let lastSlotKey: string | null = null;
    let sawSubject = false;
    let namelessRows = 0;

    for (const row of rows) {
      const { id, cells } = row;
      if (isHeaderRow(cells)) continue;

      // Subject header row: usually 1 cell (colspan=10/11), check first cell for course code header
      if (cells.length <= 4) {
        const parsed = parseSubjectHeader(cells[0] ?? '');
        if (parsed) {
          sawSubject = true;
          currentCourse = parsed;
          lastSlotKey = null;
          if (!courseMap.has(parsed.code)) {
            courseMap.set(parsed.code, { ...parsed, source });
          }
          continue;
        }
        if (COURSE_CODE_START.test(cells[0] ?? '')) {
          // Looks like a subject header we can't read. Stop here: its rows must not be
          // filed under the previous subject.
          sawSubject = true;
          warnings.push(`Page ${pageIdx + 1}: skipped unreadable subject header "${(cells[0] ?? '').slice(0, 60)}"`);
          currentCourse = null;
          lastSlotKey = null;
          continue;
        }
      }

      if (!currentCourse) {
        if (!sawSubject && isClassRow(cells)) namelessRows++;
        continue;
      }

      const isSubRow = id.toLowerCase().includes('subrow') || cells.length <= 6;

      if (isSubRow && lastSlotKey && slotMap.has(lastSlotKey)) {
        const dayIdx = cells.findIndex((c) => parseDay(c) !== null);
        if (dayIdx === -1) {
          continue;
        }
        const dayRaw = cells[dayIdx] ?? '';
        const timeRaw = cells[dayIdx + 1] ?? '';
        const weekRaw = cells[dayIdx + 3] ?? '';
        const room = cells[dayIdx + 4] ?? '';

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
          ...period,
          weekMask,
          weeksLabel,
          room: room || 'TBA',
        };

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

      // Standard slot row: dynamically locate Day column so extra columns (ClassMode, Lecturer, etc.) never break indexing
      const dayIdx = cells.findIndex((c) => parseDay(c) !== null);
      if (dayIdx < 3) {
        if (cells.length > 6 && /^\d+$/.test((cells[0] ?? '').trim())) {
          // A slot number with no day/time yet (TBA). Dropping it silently would hide a real class.
          warnings.push(`Page ${pageIdx + 1}: ${currentCourse.code} slot ${cells[0]} has no day/time yet, so it was left out`);
          lastSlotKey = null;
        }
        continue;
      }

      const slotNumber = (cells[0] ?? '').replace(/[^\dA-Za-z-]/g, '').trim() || String(rawRowCount + 1);
      const typeRaw = cells[1] ?? '';
      const group = cells[2] ?? '1';

      let modeRaw = '';
      let classSize = '';
      for (let k = 3; k < dayIdx; k++) {
        const val = (cells[k] ?? '').trim();
        if (/^(f2f|otl|online|physical|hybrid|blended)/i.test(val)) {
          modeRaw = val;
        } else if (/^\d{1,4}$/.test(val)) {
          classSize = val;
        }
      }

      const dayRaw = cells[dayIdx] ?? '';
      const timeRaw = cells[dayIdx + 1] ?? '';
      const weekRaw = cells[dayIdx + 3] ?? '';
      const room = cells[dayIdx + 4] ?? '';
      const remark = cells[dayIdx + 5] ?? '';

      const day = parseDay(dayRaw);
      const period = parseTimePeriod(timeRaw);
      if (day === null || !period) {
        warnings.push(`Page ${pageIdx + 1}: could not parse "${dayRaw} / ${timeRaw}" for ${currentCourse.code}`);
        continue;
      }

      const type = normalizeComponentType(typeRaw);
      const mode = normalizeClassMode(modeRaw || (room.toUpperCase().includes('OTL') ? 'OTL' : 'F2F'));
      if (weekRaw.trim() && !isReadableWeekText(weekRaw)) {
        warnings.push(`Page ${pageIdx + 1}: couldn't read weeks "${weekRaw}" for ${currentCourse.code}, assumed W1–14`);
      }
      const { weekMask, weeksLabel } = parseWeekNumber(weekRaw);
      const componentId = `${currentCourse.code}:${type}`;
      const normalizedGroup = group.toUpperCase().startsWith(type) ? group.toUpperCase() : `${type}${group}`;
      const slotKey = `${componentId}:${normalizedGroup}#${slotNumber}`;

      const meeting: Meeting = {
        day,
        ...period,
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

    if (namelessRows > 0) {
      warnings.push(
        `Page ${pageIdx + 1}: left out ${namelessRows === 1 ? 'the first class' : `the first ${namelessRows} classes`}, because there was no course name above ${namelessRows === 1 ? 'it' : 'them'}`
      );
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
