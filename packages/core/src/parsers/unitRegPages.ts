export const MAX_UNITREG_PAGES = 25;

/**
 * Extracts all referenced page numbers from UnitReg HTML pagination links/dropdowns:
 * - changePage('2') / changePage(2)
 * - reqCPage=2 query links
 * - <select name="reqCPage"><option value="2">...
 */
export function detectReferencedPages(html: string): number[] {
  const pages = new Set<number>([1]);

  const patterns = [
    /changePage\s*\(\s*['"]?(\d{1,2})['"]?\s*\)/gi,
    /reqCPage\s*=\s*['"]?(\d{1,2})['"]?/gi,
  ];

  for (const regex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const n = parseInt(m[1]!, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= MAX_UNITREG_PAGES) {
        pages.add(n);
      }
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}
