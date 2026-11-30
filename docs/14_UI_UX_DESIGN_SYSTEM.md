# UI/UX DESIGN SYSTEM SPECIFICATION: LUXURY FINANCIAL ERGONOMICS

**Author:** UI/UX Design Director  
**Product:** Kada Ledger (Mobile & Web)  
**Reference Alignment:** Directly derived from the 4 provided reference UI images  
**Date:** November 2026

---

## 1. Design Philosophy: Consumer Luxury Meets Financial Precision

Most financial tools are either sterile corporate spreadsheets (QuickBooks, Tally) or unrefined utility ledgers (Khatabook). Kada Ledger establishes a new design paradigm: **Consumer Luxury Financial Ergonomics**. 

The design combines:
- Warm, tactile organic shapes (curved sheets, circular quick actions).
- High-contrast financial legibility (custom monospace tabular figures, clear debit/credit semantics).
- Frictionless one-handed thumb ergonomics (rapid numeric keypad, swipe confirmation sliders).
- Dynamic dual-mode theming: **Terracotta Luxe** (Warm Light) and **Obsidian OLED** (Deep Dark).

---

## 2. Color Palette & Design Tokens

### 2.1 Theme A: Warm Terracotta Luxe (Day / Merchant Default)
Derived directly from Reference Image 1 (`media_1795186333381_c3c91d79.jpg`).

| Token | Hex Value | Role & Usage |
|---|---|---|
| `color-primary` | `#D9653B` | Rich Terracotta / Burnt Orange Header & Primary Buttons |
| `color-primary-light` | `#E8855F` | Coral Warm Accent & Gradient Transitions |
| `color-primary-soft` | `#F4D3C5` | Soft Coral Tint for active pill backgrounds |
| `color-surface-bg` | `#FBF8F5` | Warm Alabaster White for body backgrounds |
| `color-card-bg` | `#FFFFFF` | Crisp White for floating sheets, cards, and modal dialogs |
| `color-text-main` | `#1A1D20` | Charcoal Deep Black for primary typography |
| `color-text-muted` | `#7D848C` | Neutral Muted Gray for secondary metadata and subtitles |
| `color-accent-gold` | `#E5A84B` | Warm Gold for subscription badges and highlight tags |

### 2.2 Theme B: Obsidian OLED Dark (Night / Executive Mode)
Derived directly from Reference Image 2 (`media_1795186404389_4a2b57b1.jpg`) and Image 4.

| Token | Hex Value | Role & Usage |
|---|---|---|
| `color-dark-bg` | `#0B0E14` | True OLED Obsidian Black for background |
| `color-dark-surface` | `#151B26` | Deep Slate for elevated cards and sheets |
| `color-dark-border` | `#232B3B` | Subtle 1px borders for cards and dividers |
| `color-accent-coral` | `#EF4444` | High-contrast Coral Red for expenses, overdue alerts, and charts |
| `color-accent-white` | `#F8FAFC` | Bright White for primary numbers and callout arcs |
| `color-accent-cobalt`| `#2563EB` | Royal Blue for banking feeds and verification cards |
| `color-glow-blue` | `rgba(37,99,235,0.2)` | Frosted glass card backdrop blur and glow |

---

## 3. Signature Component Specifications

### 3.1 The Terracotta Quick-Action Header (Reference Image 1)
- **Top Bar:** Profile avatar with online status badge, business name pill, notification bell icon.
- **Hero Balance Display:** 36pt font size, bold, tabular numbers (e.g. `\$23,867` / `₹2,38,670`), with subtle branch ID and 1-tap copy icon.
- **4 Circular Quick Action Buttons (48x48dp):**
  - Styled with `#E8855F` (lighter terracotta) or `#F4D3C5` (soft coral) with deep dark icons.
  1. `[ ↙ ]` **Receive Payment** (Down-left arrow)
  2. `[ ↗ ]` **Send / Pay Bill** (Up-right arrow)
  3. `[ ⇄ ]` **Transfer / Reconcile** (Exchange arrows)
  4. `[ + ]` **Add / Create Invoice** (Plus icon)
- **Sheet Transition:** A smooth 32dp rounded top sheet (`BorderRadius.vertical(top: Radius.circular(32))`) sliding upwards to reveal content.

### 3.2 The Rapid Numeric Keypad & Swipe Action Flow (Reference Image 1)
- **Large Format Display:** 44pt hero display formatted with currency symbol and thousands separators (e.g. `\$19,29.00`).
- **Touch-Optimized Keypad:** 3x4 grid with generous tap targets (64x64dp) and subtle tactile feedback on touch.
- **Interactive Swipe Slider:**
  - Full-width pill container (`height: 60dp`, `borderRadius: 30dp`, color: `#D9653B`).
  - Circular white action thumb containing arrow `→`.
  - Text: `Swipe to Record` / `Swipe to Post`.
  - Requires continuous swipe across 85% of width to trigger posting, preventing accidental double-entries while delivering satisfying physical feedback.

### 3.3 Visual Financial Progress Bars (Reference Image 2)
Used in Invoice and Collections overview:
- Two-tone segmented progress bar:
  - **Overdue Segment:** Solid coral red fill with explicit monetary callout (e.g. `\$3,000 Overdue`).
  - **Upcoming Segment:** Diagonal-striped fill or muted slate fill with explicit callout (e.g. `\$6,320 Not due yet`).
- Total balance displayed prominently on top right (`\$9,780`).

### 3.4 Banking Reconciliation Card with "To Review" Pill (Reference Image 2)
- Frosted container with rounded corners (24dp radius).
- Bank branding icon, account nickname ("Chase Operating Checking"), updated timestamp ("Updated 2 mins ago").
- Comparative balances: Bank Feed Balance (`\$16,786`) vs Ledger Balance (`\$3,450`).
- **Review Pill Badge:** Prominent circular/pill counter: `"120 To Review"`, which navigates directly into the swipe reconciliation queue.

### 3.5 Floating Pill Bottom Navigation (Reference Images 1 & 3)
- Floating dock elevated 16dp above screen bottom.
- 4 primary destinations with custom micro-icons:
  1. `Home` (Dashboard overview)
  2. `Ledger` (Customers, Suppliers, Invoices)
  3. `Analytics` (Charts, Reports, Statements)
  4. `Settings` (Business, Branches, Staff)
- Active tab indicated by a smooth animated glowing pill backdrop.
