# Test report

23 December 2026 · Branch `product-quality` on a815ad87, uncommitted · Local machine, synthetic data only

Nothing here ran against production, real customer data, live payment providers or real devices.

## Automated checks on the final code

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit -p .` | Pass, 0 errors |
| Lint | `npx eslint .` | Pass, 0 problems |
| Unit tests | `npm test` | 214 passed, 15 skipped. The skipped suite (`tests/api.test.ts`) runs only against a live `API_URL` and is skipped by design |
| Firestore emulator integration | `npm run test:emulator` (run with a private port config) | 12 suites, 80 passed, 0 failed |
| Production build, webpack | `npm run build` | Pass |
| Production build, Turbopack | `npx next build` | Pass |
| Flutter analysis | `flutter analyze` in `mobile/` | No issues |
| Flutter tests | `flutter test` in `mobile/` | 130 passed |

### Failures found and fixed during this run

- **Invoice retry regression.** The earlier uncommitted work made the invoice retry check compare stored and new invoices with Node's strict deep equality. That equality also compares object prototypes, so a genuine retry of the same invoice was refused as a conflict (emulator test `POST /api/invoices › retry with the same key` failed: expected 200, got 409). It now compares a key-order-independent JSON form (`stableJson` in `lib/firestore-utils.ts`). The test passes again, and changing a line under the same key still returns 409.
- **Amounts broken across lines.** A stylesheet rule added earlier capped row amounts at 48% of their own column and let them break anywhere. In the customer panel at 1920 px, ₹300.00 rendered as "₹30 / 0.00". Row amounts now never wrap (`app/ledger-theme.css`). Measured afterwards: 22 amounts on the entries page, none wrapped, no horizontal overflow at 320 px or 1920 px.

## Browser checks, local stack with the seeded demo shop

The local stack runs its own Firestore emulator and the seed in `scripts/dev/seed-emulator.ts`.

**Figures checked by hand against the seed data:**

| Figure | Independent calculation | Shown |
|---|---|---|
| Total to collect | 1,212.50 + 3,280.00 + 5,385.25 + 680.00 + 450.00 + 6,850.75 = 17,858.50 | ₹17,858.50 |
| Advances | Meera: 760 − 100 − 660 − 200 = −200.00 | ₹200.00 in advances |
| Shop net total stored (`totalPending`) | 17,858.50 − 200.00 | 17,658.5 |
| Collected today | Lakshmi ₹300 payment | ₹300.00 |
| Given today | Asha's ₹120 credit is seeded with a 6-hour offset, which at 02:27 falls on the previous day | ₹0.00 (correct) |

**Workflow run on screen:** give Lakshmi Menon a ₹50.25 credit, then undo it.

- After the credit: balance ₹730.25, credit-limit bar 37% (730.25 of 2,000 is 36.5%).
- After undo: balance ₹680.00. The original is struck through and kept, a reversal entry is added, and the toast says a reversal was added.
- Stored in Firestore afterwards: `balanceMinor: "68000"`, `balance: 680`.

**Responsive sweep, 13 dashboard pages** (home, reports, banking, collections, customers, expenses, GST, inventory, invoices, new invoice, settings, suppliers, entries):

| Width | Method | Horizontal overflow | Error states |
|---|---|---|---|
| 320, 360, 390, 430, 768 | Each page in a sandboxed frame | None | None |
| 1024 | First half in frames, second half loaded directly | None | None |
| 1440, 1920 | Screenshots of reports and entries | None | None |
| 1280 | Not separately swept (between the 1024 and 1440 checks) | Not verified | Not verified |

Expected redirects: `/dashboard/reports` opens analytics, and at desktop width the customer list opens the first customer beside it.

**Not checked in the browser:** light theme, keyboard-only navigation, screen readers, 200% zoom, the admin panel, marketing pages, the invoice and supplier flows on screen, and Safari or Firefox.

## Earlier evidence kept from the 21 December run

`docs/quality/README.md` lists Flutter before and after screenshots at the nine required widths. They are test-engine renders, not device captures.

## What remains unverified

Payment provider round trips (Razorpay, Google Play, App Store), real phones, offline sync on devices, the Postgres ledger relay in staging, restoring a backup into a separate project, load at scale, and the deployed site. Performance numbers were not measured in this run. No load test was run, so no scalability claim is made.
