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

// Minimal pure-Node PNG encoder for crisp Apple-blue rounded-square extension icons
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

function generateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.24;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - radius), 0);
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - radius), 0);
      const dist = Math.hypot(dx, dy);
      const inside = dist <= radius;

      const idx = rowStart + 1 + x * 4;
      if (!inside) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Apple System Blue gradient (#0A84FF -> #0055D4) + subtle white calendar grid glyphs
      const t = (x + y) / (size * 2);
      let r = Math.round(10 * (1 - t) + 0 * t);
      let g = Math.round(132 * (1 - t) + 88 * t);
      let b = Math.round(255 * (1 - t) + 225 * t);

      // Draw crisp white calendar header + 2x2 clash-free blocks inside
      const nx = x / size;
      const ny = y / size;
      const inInner = nx >= 0.22 && nx <= 0.78 && ny >= 0.24 && ny <= 0.78;
      const isTopBar = inInner && ny <= 0.36;
      const isBlock1 = nx >= 0.26 && nx <= 0.48 && ny >= 0.44 && ny <= 0.58;
      const isBlock2 = nx >= 0.52 && nx <= 0.74 && ny >= 0.44 && ny <= 0.72;
      const isBlock3 = nx >= 0.26 && nx <= 0.48 && ny >= 0.63 && ny <= 0.72;

      if (isTopBar || isBlock1 || isBlock2 || isBlock3) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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

// Copy static manifest & popup assets
cpSync(publicDir, distDir, { recursive: true });

// Bundle service worker (ESM)
await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/background.ts')],
  bundle: true,
  format: 'esm',
  target: 'chrome114',
  outfile: path.join(distDir, 'background.js'),
  minify: true,
});

// Bundle content scripts & popup (IIFE — required for MV3 classic content scripts)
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
