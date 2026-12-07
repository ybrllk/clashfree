# ClashFree

A fast, local-first university timetable planner built for **UTAR** students (with a pluggable adapter layer and manual course builder for any university).

## Key Features (Milestone 1)

- **Week-Aware Bitmask Engine (`@clashfree/core`)** — 30-min time masks paired with 16-bit week masks so Odd/Even week labs and half-semester modules never trigger false clashes.
- **MRV Web Worker Solver + Top-K Shape Grouping** — Solves off the main thread in milliseconds, collapses identical-time backup groups (`P1 / P2`, `T1 / T2`), and ranks schedules by soft preferences (*Fewest Physical Campus Days*, *Sleep In*, *Protect Lunch*, *Zero Gaps*, *Sync Friends*).
- **Direct-Manipulation Calendar UI (`apps/web`)** — Apple iOS 26 Liquid Glass styling (Light & Dark mode), drag-to-paint blocked hours, hover/click **Ghost Alternative-Slot Overlays**, and **Plan A / B / C** side-by-side comparison.
- **Minimal-Relaxation Clash Explainer** — When `0` valid timetables match, suggests clickable 1-step fixes with exact recovery counts.
- **Registration Panic Mode** — Lock secured slots as Registered, hit **Slot Full!** to immediately re-solve around secured slots, and 1-click copy course codes & slot numbers.
- **Zero-Backend Sharing & Exports** — Compressed `#plan=` URLs for **Friend Overlay & Sync**, RFC 5545 `.ics` calendar export with exact week `RDATE`s, 2× HiDPI Canvas PNG wallpapers (`16:9` desktop & `9:16` phone lockscreen), and plain-text bidding checklists.

## Local Development

```bash
pnpm install
pnpm dev
```

## Testing & Production Build

```bash
pnpm test
pnpm typecheck
pnpm build
```

The production static bundle is emitted to `apps/web/dist` and deploys cleanly to **GitHub Pages**, **Cloudflare Pages**, or **Vercel** with zero backend required.
