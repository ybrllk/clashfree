# ClashFree

A fast, local-first university timetable planner built for **UTAR** students (with a pluggable adapter layer and manual course builder for any university).

## Live App & Chrome/Edge Extension

- **Web App:** https://ybrllk.github.io/clashfree/
- **UTAR UnitReg Live Sync Extension (MV3):** Download directly from **Import → UnitReg Live Sync** inside the web app (`clashfree-extension.zip`), unzip, and load via `chrome://extensions` (or `edge://extensions`) → **Developer mode** → **Load unpacked**.

## Key Features

### Milestone 1 — Core Engine & Liquid Glass Web App
- **Week-Aware Bitmask Engine (`@clashfree/core`)** — 30-min time masks paired with 16-bit week masks so Odd/Even week labs and half-semester modules never trigger false clashes.
- **MRV Web Worker Solver + Top-K Shape Grouping** — Solves off the main thread in milliseconds, collapses identical-time backup groups (`P1 / P2`, `T1 / T2`), and ranks schedules by soft preferences (*Fewest Physical Campus Days*, *Sleep In*, *Protect Lunch*, *Zero Gaps*, *Sync Friends*).
- **Direct-Manipulation Calendar UI (`apps/web`)** — Apple iOS 26 Liquid Glass styling (Light & Dark mode), drag-to-paint blocked hours, hover/click **Ghost Alternative-Slot Overlays**, and **Plan A / B / C** side-by-side comparison.
- **Minimal-Relaxation Clash Explainer** — When `0` valid timetables match, suggests clickable 1-step fixes with exact recovery counts.
- **Registration Panic Mode** — Lock secured slots as Registered, hit **Slot Full!** to immediately re-solve around secured slots, and 1-click copy course codes & slot numbers.
- **Zero-Backend Sharing & Exports** — Compressed `#plan=` URLs for **Friend Overlay & Sync**, RFC 5545 `.ics` calendar export with exact week `RDATE`s, 2× HiDPI Canvas PNG wallpapers (`16:9` desktop & `9:16` phone lockscreen), and plain-text bidding checklists.

### Milestone 2 — Live UTAR UnitReg Verification (`apps/extension`)
- **Zero-Password Manifest V3 Companion Extension (~30 KB)** — Log in normally on UTAR's official `unitreg.utar.edu.my` site; the extension never touches login inputs.
- **Automatic Multi-Page Collection** — Navigates to `masterSchedule.jsp`, steps through every pagination page (`changePage(2)`, `changePage(3)`, ...), parses all offered courses with `@clashfree/core`, optionally logs out cleanly (`logout.jsp`), and delivers verified courses straight to ClashFree.
- **Live Pre-Plan Verification Diff** — Flags any pre-planned courses not offered this trimester and any pinned slots that changed or disappeared on UnitReg.

## Local Development

```bash
pnpm install
pnpm dev
```

## Testing & Full Production Build

```bash
pnpm test
pnpm typecheck
pnpm build
```

- Web bundle: `apps/web/dist` (deploys to GitHub Pages, Cloudflare Pages, or Vercel for \$0)
- Chrome/Edge MV3 extension: `apps/extension/dist` (load directly via **Load unpacked**)
