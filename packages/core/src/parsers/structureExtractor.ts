import type { Course } from '../types.js';

export interface ExtractedCourseMatch {
  code: string;
  rawToken: string;
  repairedFrom?: string;
  offeredInCatalog: boolean;
  catalogCourse?: Course;
  confidence: 'exact' | 'repaired' | 'not-offered';
  semesterHint?: string;
  isElectiveHint: boolean;
}

export interface StructureExtractionResult {
  matches: ExtractedCourseMatch[];
  semesterGroups: string[];
  rawTextLength: number;
}

const EXACT_CODE_REGEX = /\b([A-Z]{2,5}\d{3,5}[A-Z]?)\b/g;
const FUZZY_TOKEN_REGEX = /\b([A-Z0-9]{6,9})\b/g;
const SEMESTER_HEADER_REGEX =
  /(?:Year\s*\d\s*(?:Trimester|Tri|Semester|Sem|Term)\s*\d|Y\d\s*[TS]\d|Trimester\s*\d|Semester\s*\d|Long\s*Trimester|Short\s*Trimester)/i;
const YEAR_HEADER_REGEX = /^Year\s*(\d)\b/i;
const ELECTIVE_HINT_REGEX = /\b(?:elective|choose\s+\d|select\s+(?:one|any|\d)|optional)\b/i;

/**
 * OCR confusion pairs with tiny substitution cost (0.15 instead of 1.0)
 * so common misreads like UCC02O44 -> UCCD2044 or UEC52053 -> UECS2053 score way closer
 * than unrelated courses.
 */
const OCR_CONFUSABLE_PAIRS = new Set<string>([
  '0:O', 'O:0', '0:D', 'D:0', '0:Q', 'Q:0',
  '1:I', 'I:1', '1:L', 'L:1', 'I:L', 'L:I',
  '2:Z', 'Z:2',
  '5:S', 'S:5',
  '6:G', 'G:6',
  '8:B', 'B:8',
  'U:V', 'V:U',
  'C:G', 'G:C',
]);

function ocrEditDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const ca = a[i - 1]!;
      const cb = b[j - 1]!;
      let subCost = 0;
      if (ca !== cb) {
        subCost = OCR_CONFUSABLE_PAIRS.has(`${ca}:${cb}`) ? 0.15 : 1.0;
      }
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + subCost
      );
    }
  }
  return dp[m]![n]!;
}

/**
 * Quick prefix normalization for obvious OCR slips in digit/letter positions of UTAR codes:
 * e.g. "UCC02O44" -> letters in first 3-4 chars, digits in last 4 chars.
 */
function normalizeCourseLikeToken(token: string): string {
  const upper = token.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (upper.length < 6 || upper.length > 9) return upper;

  // Common UTAR structure: 3-4 letters (e.g. MPU, UCCD, UECS) + 4 digits
  const prefixLen = upper.startsWith('MPU') ? 3 : 4;
  const head = upper
    .slice(0, prefixLen)
    .replace(/0/g, 'D')
    .replace(/1/g, 'I')
    .replace(/5/g, 'S')
    .replace(/8/g, 'B')
    .replace(/2/g, 'Z');

  const tail = upper
    .slice(prefixLen)
    .replace(/O|D|Q/g, '0')
    .replace(/I|L/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/G/g, '6')
    .replace(/B/g, '8');

  return head + tail;
}

function findBestCatalogFuzzyMatch(token: string, catalog: Course[]): Course | null {
  if (catalog.length === 0) return null;
  const upper = token.toUpperCase();
  const normalized = normalizeCourseLikeToken(upper);

  // Direct hit after prefix/suffix OCR repair
  const direct = catalog.find((c) => c.code === normalized);
  if (direct) return direct;

  let best: Course | null = null;
  let bestDist = Infinity;
  let tied = false;

  for (const course of catalog) {
    if (Math.abs(course.code.length - upper.length) > 1) continue;
    const dist = Math.min(
      ocrEditDistance(upper, course.code),
      ocrEditDistance(normalized, course.code)
    );
    if (dist < bestDist) {
      bestDist = dist;
      best = course;
      tied = false;
    } else if (dist === bestDist) {
      tied = true;
    }
  }

  // Only look-alike swaps (O/0, 5/S, U/V …) count as OCR damage. A plain different digit is a
  // different course: UECS2083 must never be "repaired" into UECS2053.
  return bestDist < 1 && !tied ? best : null;
}

/** Joins codes that PDF text runs split in two ("UCCD 2044"), for UTAR-style prefixes only. */
function joinSplitCodes(line: string): string {
  return line.replace(/\b(U[A-Z]{3}|F[A-Z]{3}|MPU)[\s-]+(\d{4,5})\b/g, '$1$2');
}

/**
 * Extracts course selections from Programme Structure text (PDF text stream, Tesseract OCR output,
 * or copy-pasted text) and matches / fuzzy-repairs them against the loaded course catalog.
 */
export function extractCoursesFromStructureText(
  rawText: string,
  catalog: Course[]
): StructureExtractionResult {
  const catalogByCode = new Map<string, Course>();
  for (const c of catalog) {
    catalogByCode.set(c.code.toUpperCase(), c);
  }

  const lines = rawText.split(/\r?\n/);
  const matchesByCode = new Map<string, ExtractedCourseMatch>();
  const semesterSet = new Set<string>();

  let currentSemester: string | undefined;
  let currentYear: string | undefined;
  let inElectiveSection = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const yearMatch = line.match(YEAR_HEADER_REGEX);
    if (yearMatch) currentYear = `Year ${yearMatch[1]}`;

    const semMatch = line.match(SEMESTER_HEADER_REGEX);
    if (semMatch) {
      const label = semMatch[0].replace(/\s+/g, ' ').trim();
      // "Year 2" on its own line, then "Trimester 1": keep them apart from Year 1's Trimester 1
      currentSemester = currentYear && !/^Y/i.test(label) ? `${currentYear} ${label}` : label;
      semesterSet.add(currentSemester);
      inElectiveSection = false;
    }

    if (ELECTIVE_HINT_REGEX.test(line)) {
      inElectiveSection = true;
    }

    const lineHasElective = inElectiveSection || ELECTIVE_HINT_REGEX.test(line);
    const upperLine = joinSplitCodes(line.toUpperCase());

    // 1. Exact standard course code matches first
    const matchedTokensOnLine = new Set<string>();
    let m: RegExpExecArray | null;
    EXACT_CODE_REGEX.lastIndex = 0;
    while ((m = EXACT_CODE_REGEX.exec(upperLine)) !== null) {
      const code = m[1]!;
      matchedTokensOnLine.add(code);

      const catCourse = catalogByCode.get(code);
      if (catCourse) {
        if (!matchesByCode.has(code)) {
          matchesByCode.set(code, {
            code,
            rawToken: code,
            offeredInCatalog: true,
            catalogCourse: catCourse,
            confidence: 'exact',
            semesterHint: currentSemester,
            isElectiveHint: lineHasElective,
          });
        }
      } else {
        // Might be an OCR-corrupted code that still matched [A-Z]{2,5}\d{3,5} (e.g. MPV3123 -> MPU3123)
        const repaired = findBestCatalogFuzzyMatch(code, catalog);
        if (repaired) {
          if (!matchesByCode.has(repaired.code)) {
            matchesByCode.set(repaired.code, {
              code: repaired.code,
              rawToken: code,
              repairedFrom: code,
              offeredInCatalog: true,
              catalogCourse: repaired,
              confidence: 'repaired',
              semesterHint: currentSemester,
              isElectiveHint: lineHasElective,
            });
          }
        } else if (!matchesByCode.has(code) && /^[A-Z]{3,5}\d{4,5}[A-Z]?$/.test(code)) {
          // Valid-looking course code not present in the currently loaded catalog
          matchesByCode.set(code, {
            code,
            rawToken: code,
            offeredInCatalog: false,
            confidence: 'not-offered',
            semesterHint: currentSemester,
            isElectiveHint: lineHasElective,
          });
        }
      }
    }

    // 2. Fuzzy OCR token scan for tokens that didn't even match [A-Z]{2,5}\d{3,5} (e.g., "UCC02O44", "UEC52053")
    FUZZY_TOKEN_REGEX.lastIndex = 0;
    while ((m = FUZZY_TOKEN_REGEX.exec(upperLine)) !== null) {
      const token = m[1]!;
      if (matchedTokensOnLine.has(token)) continue;
      // Require at least 2 letters and 2 digits so pure numbers/words are skipped
      const letters = (token.match(/[A-Z]/g) ?? []).length;
      const digits = (token.match(/\d/g) ?? []).length;
      if (letters < 2 || digits < 2) continue;

      const repaired = findBestCatalogFuzzyMatch(token, catalog);
      if (repaired && !matchesByCode.has(repaired.code)) {
        matchesByCode.set(repaired.code, {
          code: repaired.code,
          rawToken: token,
          repairedFrom: token,
          offeredInCatalog: true,
          catalogCourse: repaired,
          confidence: 'repaired',
          semesterHint: currentSemester,
          isElectiveHint: lineHasElective,
        });
      }
    }
  }

  // Sort: offered exact/repaired first, then not-offered
  const matches = Array.from(matchesByCode.values()).sort((a, b) => {
    if (a.offeredInCatalog !== b.offeredInCatalog) return a.offeredInCatalog ? -1 : 1;
    return a.code.localeCompare(b.code);
  });

  return {
    matches,
    semesterGroups: Array.from(semesterSet),
    rawTextLength: rawText.length,
  };
}
