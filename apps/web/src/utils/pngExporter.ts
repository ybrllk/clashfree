import {
  DAY_NAMES,
  formatMeetingTimeRange,
  formatSlotTime,
  gridSpan,
  layoutLanes,
  type GroupedTimetable,
} from '@clashfree/core';
import { getCourseColor } from '../styles/colors';
import { downloadBlob } from './browser';

export type PngAspect = '16:9' | '9:16';

export interface PngExportOptions {
  timetable: GroupedTimetable;
  allCourseCodes: string[];
  aspect: PngAspect;
  theme: 'light' | 'dark';
  title: string;
  subtitle: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Renders a deterministic 2x HiDPI Liquid Glass PNG timetable card directly on an HTML5 Canvas.
 * Supports 16:9 desktop (2560x1440) and 9:16 phone lockscreen (1290x2796 with top clock safe area).
 */
export function renderTimetableToCanvas(
  canvas: HTMLCanvasElement,
  opts: PngExportOptions
): void {
  const { timetable, allCourseCodes, aspect, theme, title, subtitle } = opts;
  const isPhone = aspect === '9:16';
  const width = isPhone ? 1290 : 2560;
  const height = isPhone ? 2796 : 1440;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dark = theme === 'dark';

  // 1. Ambient Liquid Glass Mesh Background
  ctx.fillStyle = dark ? '#090D16' : '#EEF2F8';
  ctx.fillRect(0, 0, width, height);

  const blobs = dark
    ? [
        { x: width * 0.14, y: height * 0.16, r: width * 0.45, color: 'rgba(14, 165, 233, 0.28)' },
        { x: width * 0.86, y: height * 0.14, r: width * 0.42, color: 'rgba(168, 85, 247, 0.26)' },
        { x: width * 0.78, y: height * 0.84, r: width * 0.45, color: 'rgba(236, 72, 153, 0.22)' },
        { x: width * 0.20, y: height * 0.82, r: width * 0.42, color: 'rgba(20, 184, 166, 0.20)' },
      ]
    : [
        { x: width * 0.14, y: height * 0.16, r: width * 0.45, color: 'rgba(56, 189, 248, 0.30)' },
        { x: width * 0.86, y: height * 0.14, r: width * 0.42, color: 'rgba(168, 85, 247, 0.24)' },
        { x: width * 0.78, y: height * 0.84, r: width * 0.45, color: 'rgba(251, 146, 60, 0.22)' },
        { x: width * 0.20, y: height * 0.82, r: width * 0.42, color: 'rgba(52, 211, 153, 0.24)' },
      ];

  for (const b of blobs) {
    const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    grad.addColorStop(0, b.color);
    // Fade to the same hue: 'transparent' is transparent black and leaves a grey halo in some browsers
    grad.addColorStop(1, b.color.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Layout Geometry (Phone adds top safe area for lockscreen clock)
  const padX = isPhone ? 64 : 96;
  const topSafe = isPhone ? 620 : 72;
  const bottomSafe = isPhone ? 180 : 72;
  const cardX = padX;
  const cardY = topSafe;
  const cardW = width - padX * 2;
  const cardH = height - topSafe - bottomSafe;

  // Main frosted glass panel
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, isPhone ? 44 : 38);
  ctx.fillStyle = dark ? 'rgba(22, 28, 42, 0.76)' : 'rgba(255, 255, 255, 0.76)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.90)';
  ctx.stroke();
  ctx.restore();

  const textPrimary = dark ? '#F8FAFC' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const hairline = dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)';
  const fontBase = '-apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';

  // Header inside card
  const innerPad = isPhone ? 42 : 52;
  ctx.fillStyle = textPrimary;
  ctx.font = `700 ${isPhone ? 44 : 42}px ${fontBase}`;
  ctx.fillText(title, cardX + innerPad, cardY + innerPad + 36);

  ctx.fillStyle = textMuted;
  ctx.font = `500 ${isPhone ? 26 : 24}px ${fontBase}`;
  ctx.fillText(subtitle, cardX + innerPad, cardY + innerPad + (isPhone ? 76 : 72));

  // Determine active days (Mon..Fri, plus Sat/Sun if needed)
  let maxDay = 4;
  let minSlot = 2; // 08:00
  let maxSlot = 22; // 18:00
  for (const s of timetable.slots) {
    for (const m of s.meetings) {
      if (m.day > maxDay) maxDay = m.day;
      if (m.startSlot < minSlot) minSlot = m.startSlot;
      if (m.endSlot > maxSlot) maxSlot = m.endSlot;
    }
  }
  minSlot = Math.floor(minSlot / 2) * 2;
  maxSlot = Math.ceil(maxSlot / 2) * 2;
  const numDays = maxDay + 1;
  const totalTicks = Math.max(16, maxSlot - minSlot);

  // Calendar grid region
  const gridX = cardX + innerPad;
  const gridY = cardY + innerPad + (isPhone ? 114 : 104);
  const gridW = cardW - innerPad * 2;
  const gridH = cardH - (gridY - cardY) - innerPad;

  const timeColW = isPhone ? 92 : 112;
  const headerH = isPhone ? 58 : 54;
  const colW = (gridW - timeColW) / numDays;
  const rowTickH = (gridH - headerH) / totalTicks;

  // Grid outline
  ctx.save();
  drawRoundedRect(ctx, gridX, gridY, gridW, gridH, 24);
  ctx.fillStyle = dark ? 'rgba(15, 23, 42, 0.42)' : 'rgba(255, 255, 255, 0.56)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = hairline;
  ctx.stroke();
  ctx.clip();

  // Day headers
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(gridX, gridY + headerH);
  ctx.lineTo(gridX + gridW, gridY + headerH);
  ctx.stroke();

  for (let d = 0; d < numDays; d++) {
    const x = gridX + timeColW + d * colW;
    ctx.beginPath();
    ctx.moveTo(x, gridY);
    ctx.lineTo(x, gridY + gridH);
    ctx.stroke();

    ctx.fillStyle = textPrimary;
    ctx.font = `700 ${isPhone ? 24 : 24}px ${fontBase}`;
    ctx.textAlign = 'center';
    ctx.fillText(DAY_NAMES[d]!, x + colW / 2, gridY + headerH * 0.66);
  }
  ctx.textAlign = 'left';

  // Hourly horizontal lines + time labels
  for (let t = minSlot; t <= maxSlot; t += 2) {
    const y = gridY + headerH + (t - minSlot) * rowTickH;
    ctx.beginPath();
    ctx.moveTo(gridX, y);
    ctx.lineTo(gridX + gridW, y);
    ctx.strokeStyle = hairline;
    ctx.stroke();

    if (t < maxSlot) {
      ctx.fillStyle = textMuted;
      ctx.font = `600 ${isPhone ? 20 : 20}px ${fontBase}`;
      ctx.textAlign = 'right';
      ctx.fillText(formatSlotTime(t), gridX + timeColW - 14, y + 26);
    }
  }
  ctx.textAlign = 'left';

  // Draw class cards (supporting side-by-side split for odd/even overlapping hours)
  interface PlacedBlock {
    day: number;
    startSlot: number;
    endSlot: number;
    courseCode: string;
    courseName: string;
    group: string;
    room: string;
    weeksLabel: string;
    mode: string;
    /** Real time, for classes the hour lines can't show exactly */
    offGridTime: string;
  }

  const blocks: PlacedBlock[] = [];
  for (const s of timetable.slots) {
    const eqGroups = (timetable.equivalentGroups[s.componentId] ?? [s]).map((e) => e.group).join('/');
    for (const m of s.meetings) {
      blocks.push({
        day: m.day,
        ...gridSpan(m),
        offGridTime: m.startMin === undefined ? '' : `${formatMeetingTimeRange(m)} · `,
        courseCode: s.courseCode,
        courseName: s.courseName,
        group: eqGroups,
        room: m.room,
        weeksLabel: m.weeksLabel,
        mode: s.mode,
      });
    }
  }

  for (let d = 0; d < numDays; d++) {
    const dayBlocks = blocks.filter((b) => b.day === d);
    layoutLanes(dayBlocks, (b) => b).forEach(({ item: b, laneIdx, laneCount }) => {
      const pad = 6;
      const laneW = (colW - pad * (laneCount + 1)) / laneCount;
      const bx = gridX + timeColW + d * colW + pad + laneIdx * (laneW + pad);
      const by = gridY + headerH + (b.startSlot - minSlot) * rowTickH + 4;
      const bh = (b.endSlot - b.startSlot) * rowTickH - 8;

      const color = getCourseColor(b.courseCode, allCourseCodes, theme);

      ctx.save();
      drawRoundedRect(ctx, bx, by, laneW, bh, 16);
      ctx.fillStyle = color.glass;
      ctx.fill();
      ctx.lineWidth = b.mode === 'online' ? 2.5 : 2;
      if (b.mode === 'online') ctx.setLineDash([8, 6]);
      ctx.strokeStyle = color.border;
      ctx.stroke();
      ctx.setLineDash([]);

      // Left vertical pill accent
      drawRoundedRect(ctx, bx + 5, by + 10, 5, Math.max(12, bh - 20), 4);
      ctx.fillStyle = color.solid;
      ctx.fill();

      // Clip text neatly inside card
      ctx.clip();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, bx, by, laneW, bh, 16);
      ctx.clip();

      const tx = bx + 18;
      ctx.fillStyle = color.text;
      ctx.font = `700 ${isPhone ? (laneCount > 1 ? 18 : 22) : (laneCount > 1 ? 20 : 24)}px ${fontBase}`;
      ctx.fillText(`${b.courseCode} ${b.group}`, tx, by + 32);

      if (bh > 64) {
        ctx.font = `500 ${isPhone ? 17 : 19}px ${fontBase}`;
        ctx.globalAlpha = 0.85;
        ctx.fillText(`${b.offGridTime}${b.room}`, tx, by + 58);
      }
      if (bh > 94) {
        ctx.font = `500 ${isPhone ? 16 : 18}px ${fontBase}`;
        ctx.globalAlpha = 0.72;
        ctx.fillText(`${b.weeksLabel} · ${b.mode === 'online' ? 'Online' : 'F2F'}`, tx, by + 84);
      }
      ctx.restore();
    });
  }

  ctx.restore();

  // Subtle footer watermark
  ctx.fillStyle = textMuted;
  ctx.font = `600 ${isPhone ? 22 : 20}px ${fontBase}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    `Made with ClashFree · ${timetable.score.physicalDayCount} Physical Campus Days`,
    width / 2,
    height - (isPhone ? 76 : 28)
  );
  ctx.textAlign = 'left';
}

export function downloadTimetablePng(opts: PngExportOptions, filename: string): void {
  const canvas = document.createElement('canvas');
  renderTimetableToCanvas(canvas, opts);
  canvas.toBlob((blob) => {
    if (blob) downloadBlob(blob, filename);
  }, 'image/png');
}
