export type ExtractionProgressCb = (pct: number, label: string) => void;

/**
 * Upscales small screenshots and converts to crisp grayscale contrast on an offscreen canvas
 * before OCR so tiny portal text (like 11px course codes) reads accurately in Tesseract.js.
 */
async function preprocessImageForOcr(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const scale = bitmap.width < 1400 ? Math.min(2.5, Math.ceil(1600 / Math.max(1, bitmap.width))) : 1;
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize 2D canvas context for OCR.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.filter = 'grayscale(100%) contrast(130%)';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return canvas;
}

/**
 * Runs client-side OCR in a lazy-loaded Tesseract.js Web Worker ($0, 100% on-device).
 */
export async function extractTextFromImage(
  image: Blob,
  onProgress?: ExtractionProgressCb
): Promise<string> {
  onProgress?.(5, 'Preparing image for OCR…');
  const canvas = await preprocessImageForOcr(image);

  onProgress?.(15, 'Loading local OCR engine…');
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        const pct = Math.min(98, Math.round(25 + m.progress * 73));
        onProgress?.(pct, `Reading screenshot (${Math.round(m.progress * 100)}%)…`);
      } else if (m.status) {
        onProgress?.(20, 'Initializing OCR language data…');
      }
    },
  });

  try {
    const result = await worker.recognize(canvas);
    onProgress?.(100, 'Done');
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

interface PdfTextItemLike {
  str?: string;
  transform?: number[];
}

/**
 * Rebuilds visual rows from PDF text runs. Runs join the current row while their baseline is within
 * a few points of it, so a table row never splits just because its cells differ slightly in height.
 */
export function groupPdfItemsIntoLines(items: readonly PdfTextItemLike[]): string[] {
  const ROW_TOLERANCE = 3;
  const runs = items
    .map((i) => ({ text: (i.str ?? '').trim(), x: i.transform?.[4] ?? 0, y: i.transform?.[5] ?? 0 }))
    .filter((r) => r.text)
    .sort((a, b) => b.y - a.y);
  const rows: Array<typeof runs> = [];
  for (const run of runs) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0]!.y - run.y) <= ROW_TOLERANCE) row.push(run);
    else rows.push([run]);
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x).map((r) => r.text).join(' '));
}

/**
 * Extracts line-grouped text from a PDF file using lazy-loaded pdfjs-dist ($0, instant).
 * If the PDF contains only scanned images (< 25 chars of text), falls back to OCR automatically.
 */
export async function extractTextFromPdf(
  file: File,
  onProgress?: ExtractionProgressCb
): Promise<{ text: string; usedOcrFallback: boolean }> {
  onProgress?.(10, 'Loading PDF reader…');
  const pdfjs = await import('pdfjs-dist');
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const lines: string[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    onProgress?.(
      Math.round(15 + (p / Math.max(1, doc.numPages)) * 75),
      `Reading PDF page ${p} of ${doc.numPages}…`
    );
    const page = await doc.getPage(p);
    const content = await page.getTextContent();

    lines.push(...groupPdfItemsIntoLines(content.items as PdfTextItemLike[]));
  }

  const joined = lines.join('\n').trim();
  if (joined.length >= 25) {
    onProgress?.(100, 'PDF text extracted');
    return { text: joined, usedOcrFallback: false };
  }

  // Scanned image-only PDF fallback -> render up to first 3 pages and run local OCR
  onProgress?.(20, 'Scanned PDF detected — switching to local OCR…');
  const ocrTexts: string[] = [];
  const maxOcrPages = Math.min(3, doc.numPages);
  for (let p = 1; p <= maxOcrPages; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      const pageText = await extractTextFromImage(blob, (pct, lbl) => {
        onProgress?.(pct, `Page ${p}/${maxOcrPages}: ${lbl}`);
      });
      ocrTexts.push(pageText);
    }
  }

  return { text: ocrTexts.join('\n'), usedOcrFallback: true };
}
