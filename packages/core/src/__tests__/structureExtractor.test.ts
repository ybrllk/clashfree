import { describe, expect, it } from 'vitest';
import { UTAR_DEMO_COURSES } from '../demo/utarDemoData.js';
import { extractCoursesFromStructureText } from '../parsers/structureExtractor.js';

describe('Programme Structure text & OCR fuzzy extractor', () => {
  it('extracts exact codes, groups by semester, and flags electives & unoffered courses', () => {
    const sample = `
      BSc (Hons) Computer Science
      Year 2 Trimester 1
      UCCD2044 Object-Oriented Programming [4]
      UECS2053 Data Structures & Algorithms [3]
      UCCD9999 Legacy Unoffered Course [3]

      Year 2 Trimester 2
      Elective Group (Choose 1):
      UCCD2203 Database Systems [3]
      MPU3123 Ethics & Civilization [3]
    `;

    const res = extractCoursesFromStructureText(sample, UTAR_DEMO_COURSES);
    expect(res.semesterGroups).toEqual(['Year 2 Trimester 1', 'Year 2 Trimester 2']);

    const oop = res.matches.find((m) => m.code === 'UCCD2044');
    expect(oop?.offeredInCatalog).toBe(true);
    expect(oop?.confidence).toBe('exact');
    expect(oop?.semesterHint).toBe('Year 2 Trimester 1');
    expect(oop?.isElectiveHint).toBe(false);

    const db = res.matches.find((m) => m.code === 'UCCD2203');
    expect(db?.semesterHint).toBe('Year 2 Trimester 2');
    expect(db?.isElectiveHint).toBe(true);

    const unoffered = res.matches.find((m) => m.code === 'UCCD9999');
    expect(unoffered?.offeredInCatalog).toBe(false);
    expect(unoffered?.confidence).toBe('not-offered');
  });

  it('auto-repairs common OCR character confusions against the loaded catalog', () => {
    const noisyOcr = `
      Year 2 Trimester 1
      UCC02O44 Object-Oriented Programming
      UEC52053 Data Structures
      MPV3123 Ethics & Civilization
    `;

    const res = extractCoursesFromStructureText(noisyOcr, UTAR_DEMO_COURSES);
    const codes = res.matches.map((m) => m.code);
    expect(codes).toContain('UCCD2044');
    expect(codes).toContain('UECS2053');
    expect(codes).toContain('MPU3123');

    const repairedOop = res.matches.find((m) => m.code === 'UCCD2044');
    expect(repairedOop?.confidence).toBe('repaired');
    expect(repairedOop?.repairedFrom).toBe('UCC02O44');
  });
});
