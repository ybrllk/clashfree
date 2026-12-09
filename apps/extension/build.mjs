import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const publicDir = path.join(__dirname, 'public');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });
mkdirSync(path.join(distDir, 'icons'), { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function inRoundedRect(nx, ny, x1, y1, x2, y2, r) {
  if (nx < x1 || nx > x2 || ny < y1 || ny > y2) return false;
  const cx = Math.min(Math.max(nx, x1 + r), x2 - r);
  const cy = Math.min(Math.max(ny, y1 + r), y2 - r);
  return Math.hypot(nx - cx, ny - cy) <= r;
}

function blendPixel(bg, fg, alpha) {
  return [
    Math.round(bg[0] * (1 - alpha) + fg[0] * alpha),
    Math.round(bg[1] * (1 - alpha) + fg[1] * alpha),
    Math.round(bg[2] * (1 - alpha) + fg[2] * alpha),
  ];
}

/** Renders the Apple Calendar Glass Tile logo cleanly into a PNG buffer */
function generateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pad = 4 / 128;
  const radius = 28 / 128;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    const ny = (y + 0.5) / size;

    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const idx = rowStart + 1 + x * 4;

      if (!inRoundedRect(nx, ny, pad, pad, 1 - pad, 1 - pad, radius)) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Base frosted white tile
      let rgb = [255, 255, 255];

      // Top Apple Blue -> Indigo calendar header band (y <= 42/128)
      if (ny <= 42 / 128) {
        const t = Math.min(1, Math.max(0, (nx - pad) / (1 - 2 * pad)));
        rgb = [
          Math.round(10 * (1 - t) + 88 * t),
          Math.round(132 * (1 - t) + 86 * t),
          Math.round(255 * (1 - t) + 214 * t),
        ];

        // White calendar binding rings
        if (
          inRoundedRect(nx, ny, 34 / 128, 16 / 128, 44 / 128, 30 / 128, 5 / 128) ||
          inRoundedRect(nx, ny, 84 / 128, 16 / 128, 94 / 128, 30 / 128, 5 / 128)
        ) {
          rgb = blendPixel(rgb, [255, 255, 255], 0.92);
        }
      } else {
        // Apple-colored course blocks with left accent bars
        const blocks = [
          { x1: 20 / 128, y1: 54 / 128, x2: 62 / 128, y2: 76 / 128, col: [0, 122, 255], a: 0.2 },
          { x1: 66 / 128, y1: 54 / 128, x2: 108 / 128, y2: 76 / 128, col: [52, 199, 89], a: 0.22 },
          { x1: 20 / 128, y1: 84 / 128, x2: 80 / 128, y2: 106 / 128, col: [175, 82, 222], a: 0.2 },
          { x1: 86 / 128, y1: 84 / 128, x2: 108 / 128, y2: 106 / 128, col: [255, 149, 0], a: 0.24 },
        ];

        for (const b of blocks) {
          if (inRoundedRect(nx, ny, b.x1, b.y1, b.x2, b.y2, 6 / 128)) {
            if (nx <= b.x1 + 6 / 128) {
              rgb = b.col;
            } else {
              rgb = blendPixel(rgb, b.col, b.a);
            }
          }
        }
      }

      // Subtle outer hairline border on tile edge
      const nearEdge = !inRoundedRect(nx, ny, pad + 1.5 / size, pad + 1.5 / size, 1 - pad - 1.5 / size, 1 - pad - 1.5 / size, Math.max(0.01, radius - 1.5 / size));
      if (nearEdge && ny > 42 / 128) {
        rgb = blendPixel(rgb, [15, 23, 42], 0.14);
      }

      raw[idx] = rgb[0];
      raw[idx + 1] = rgb[1];
      raw[idx + 2] = rgb[2];
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  writeFileSync(path.join(distDir, 'icons', `icon-${size}.png`), generateIconPng(size));
}

cpSync(publicDir, distDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/background.ts')],
  bundle: true,
  format: 'esm',
  target: 'chrome114',
  outfile: path.join(distDir, 'background.js'),
  minify: true,
});

await esbuild.build({
  entryPoints: [
    path.join(__dirname, 'src/content-unitreg.ts'),
    path.join(__dirname, 'src/content-clashfree.ts'),
    path.join(__dirname, 'src/popup.ts'),
  ],
  bundle: true,
  format: 'iife',
  target: 'chrome114',
  outdir: distDir,
  minify: true,
});

console.log('Built @clashfree/extension -> apps/extension/dist');
