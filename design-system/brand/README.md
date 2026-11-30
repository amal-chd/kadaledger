# Kada Ledger brand mark (2026-11-22)

**Concept:** a "K" drawn as an open ledger. The upright is the book's spine, the arms are pages opening, the three ruled lines on the left are the ledger lines, and the dot is a settled balance. One flat shape: legible from 29 px (iOS Settings) to billboard size.

| File | Use |
|---|---|
| `kada-ledger-mark.svg` | Master mark, rounded tile (web, docs, Android launcher, in-app) |
| `kada-ledger-icon-square.svg` | Full-bleed square for OS-masked icons (iOS App Store / home screen) |
| `kada-ledger-wordmark.svg` / `.png` | Mark + "Kada Ledger" for headers and marketing |
| `kada-ledger-mark-1024.png` | 1024 px raster |
| `legacy/` | Previous logo files, kept for reference |

**Colours:** tile `#C4532B` (gradient `#D2603A` → `#B4471F`), mark `#FFF6EF`, dot `#FFC9A8`. White text on `#C4532B` meets WCAG AA (≈4.6:1).

**Don't:** recolour the mark, add effects, place the cream mark on light backgrounds without the tile, or stretch it.

**Generated assets** (re-run after editing the SVGs): iOS `AppIcon.appiconset` (all sizes, no alpha), Android `mipmap-*/ic_launcher.png`, web `app/icon.png`, `app/apple-icon.png`, `public/brand-logo-final.png`, app `mobile/assets/brand/logo.png`. The generation script is in the 2026-11-22 session notes; it uses `sharp` from the repo's node_modules.

**Trademark:** before launch, run a trademark search for the name and mark in each launch market. This file does not establish any rights.
