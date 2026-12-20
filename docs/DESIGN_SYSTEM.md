# Kada product family — design system

One design language for every product site (Kada Ledger, Sellix, and future products), taken from the Sellix (sellrapp) codebase so the products read as a family. Each product changes **only its accent colour**.

## Files

| File | What it is | Copy to another product? |
|---|---|---|
| `app/design-system.css` | Tokens (`@theme`) + header offset, wordmark, prose styles | Yes — then change the 5 `--color-brand*` values |
| `components/marketing/ui.tsx` | Primitives: `Container`, `Section`, `DarkBand`, `Eyebrow`, `SectionHeader`, `Button`, `CtaPair`, `Card`, `IconTile`, `FeatureCard`, `CheckList`, `Breadcrumbs`, `BrandBlobs`, `PageHero`, `Screenshot`, `MediaPanel`, `ShowcaseRow`, `Stat`, `ClosingCta`, `LegalPage`, `JsonLd` | Yes — same API as Sellix's `components/marketing/ui.tsx` |
| `components/marketing/MarketingHeader.tsx` | Floating pill header, mega-menus, mobile sheet | Yes — replace the menu data |
| `components/Footer.tsx` | Ink footer with rounded top | Yes — replace the link groups |
| `components/brand/BrandLockup.tsx` | Mark + lowercase Outfit wordmark | Per product |
| `components/auth/AuthShell.tsx` | Sign-in, sign-up and setup: one question per screen beside the shop drawing, with the ledger cover, as in the mobile app | Yes |
| `app/dashboard/layout.tsx` | App frame: bottom tabs under 768px, icon rail to 1279px, labelled side bar from 1280px | Pattern |
| `components/dashboard/app-nav.tsx` | Side bar, phone tabs, New menu, More sheet | Pattern |
| `components/dashboard/list-detail.tsx` | List beside the open record from 1024px, one at a time below | Pattern |
| `components/dashboard/ui.tsx` | Dashboard hero card, rows, entries, day groups, chips, filters, loading, empty and error states | Pattern |
| `contexts/confirm-context.tsx` | `useConfirm()`: the sheet that asks before undoing or deleting; never `window.confirm` | Pattern |
| `app/ledger-theme.css` | Warm paper colours for `.kada-app` only, light and dark; the marketing site is untouched | Pattern |

## Tokens

**Shared by the family**

| Token | Value | Use |
|---|---|---|
| `ink` | `#0b1b33` | Headings, primary buttons, dark bands, footer |
| `ink-soft` | `#13294b` | Primary button hover |
| `sun` | `#ffd149` | CTA on dark, arrow chip, eyebrow dot, "New" badge |
| `sun-soft` | `#fff4cc` | Gold wash shapes |
| Fonts | Outfit (display, 700–800, tight tracking) · Inter (body) | |
| Radii | 28px cards · 32–40px bands and panels · full pills for buttons | |

**Per product accent**

| Token | Kada Ledger (terracotta) | Sellix (cobalt) |
|---|---|---|
| `brand` | `#c4532b` | `#2d7ef7` |
| `brand-strong` | `#a8431f` | `#1e6fe6` |
| `brand-deep` | `#5c2410` | `#102c55` |
| `brand-soft` | `#ffeee4` | `#d4eaff` |
| `brand-wash` | `#ffd9c4` | `#a9d3ff` |

To make Kada Ledger fully cobalt like Sellix, swap the five values in `app/design-system.css`.

## Rules

- **Buttons:** pill-shaped. Primary = ink with a gold arrow chip; on dark backgrounds use `accent` (gold with an ink chip). At most one primary per view.
- **Headlines:** Outfit, sentence case. The hero puts the second line in `text-brand`.
- **Eyebrow** (white pill, gold dot) above every section title.
- **Surfaces:** white or `brand-soft` washes with organic blobs (`BrandBlobs`). Ink is kept for one `DarkBand` per page and the footer. No gradients on every card.
- **Cards:** white, `border-slate-200/80`, radius 28px, lift on hover only when clickable.
- **Screenshots** are real product captures in browser or phone chrome — never mock-ups with invented numbers.
- **Copy:** only what works today. Planned features go under "Coming next" and are labelled as not available.
- **Marketing pages are light-only.** The dashboard supports light and dark.
- **Accessibility:** focus ring in `brand-strong`, pinch-zoom allowed, 16px inputs on mobile, `prefers-reduced-motion` respected.

## Product screenshots

`public/screens/web-*.webp` are captured from the local demo stack (`npm run dev:local`) with headless Chrome at 1440×900 @2x, then resized to 2000px WebP. Re-capture them after visible dashboard changes.
