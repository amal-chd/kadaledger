# Independent release review: Kada Ledger

Date: 23 December 2026. Branch `product-quality`, uncommitted working tree.
Reviewer stance: every earlier claim treated as unverified until shown.

## Release decision: NOT READY FOR RELEASE

This is not ready for an international commercial launch. The money arithmetic, append-only ledger, idempotent retries and shop isolation held up under hand-checked tests. But three open problems would cost paying customers access, money or trust:

1. **No password recovery.** A shop owner who forgets the password and has no Apple or Google sign-in linked is locked out of their own books. Nothing issues one-time codes; `api/auth/verify` can never succeed.
2. **One shared admin password with no audit log.** Anyone holding it can suspend shops, change plans and read every shop's figures, and nobody can see who did what.
3. **The Flutter app can't choose a currency or time zone.** This review fixed that on the web. A shop that signs up on a phone outside India still gets INR, and its business day comes from the device clock offset. The currency locks after the first entry, so if the owner doesn't fix it on the web before recording anything, every amount stays in the wrong currency.

Not verified at all: real payments (Razorpay, Google Play, App Store), deploying to hosting (the Vercel account is blocked), production Firestore rules and indexes, load or latency figures, and screen-reader use. An India-only controlled beta becomes reasonable once password recovery and the admin audit log exist.

## How the review was done

- I ran the full local stack: the Firestore emulator, the seed data and Next on port 3100. I signed up as new shops and used the product like a customer, in the browser and through its API.
- Before comparing with the app, I worked out the expected result of each money operation by hand.
- Synthetic local accounts are listed at the end. No production data or live service was touched.

### Hand-checked money results (all matched)

| Scenario | Expected | App |
|---|---|---|
| 3 credits of 333.33, then payment of 1000 | −0.01 | −0.01 |
| Same request sent twice (same idempotency key) | counted once | counted once (200 replay) |
| Rejected amounts: "1,000", 0, −5, "1e3", "10.005", "abc" | 400 | 400 |
| Invoice: 3 × 99.99, 10 discount, GST 18% | taxable 289.97, tax 52.19, total 342.16 | same; stock 10→7 |
| Cancel that invoice, then cancel it again | stock back to 10, balance −100 after a 100 payment; second cancel changes nothing | same (201, then 200) |
| Supplier bill 1180, payment 500 | payable 680 | 680 |
| Same bill number + date, different amount | refused | 409 |
| Shop dashboard after the above | receivable 10.29, advances 100, net −89.71 | same |
| KWD shop: 1.234 + 2.001 + 0.333 − 0.567 | 3.001 (3 decimals) | 3.001 on API and home screen |
| KWD amount with 4 decimals | refused | 400 |
| Demo shop credit 50.25, then undo | 680 → 730.25 → 680, stored as exact minor units | same |

### Shop isolation (tested, not only read)

Signed in as one shop, I tried to read, credit or reverse another shop's customer, supplier and statement by id: every attempt returned 404. A tampered token returned 401. I also read each route that skips the standard session check:
- `public/customer/[id]` requires a signed-in shop and reads only that shop's data.
- Payment webhooks verify signatures.
- `auth/verify` is dead code.

## Issues found

Severity: **P1** can lose a customer money, data or access. **P2** gives wrong information or breaks a workflow. **P3** is minor.

### Fixed in this review

| # | Sev | Feature | Expected | Actual (before) | Root cause | Files | Correction | Verification |
|---|---|---|---|---|---|---|---|---|
| 1 | P1 | Sign-in | Vendor sign-in never grants admin | Phone "admin" plus the admin password returned an admin token from the vendor sign-in | Old shortcut in vendor login | `app/api/auth/login/route.ts` | Shortcut removed; admins use `/api/admin/login` | New emulator test "vendor sign-in never opens the admin panel" |
| 2 | P1 | International shops | A shop outside India can keep its books in its own currency and day | Every shop fixed to INR and Asia/Kolkata; nothing could change it | No setting existed | `app/api/vendor/profile/route.ts`, `app/dashboard/settings/page.tsx`, `lib/auth-client.ts`, register and social routes | Settings → "Currency and time zone". The currency (validated list) can change only before anything is recorded, checked in a transaction. The time zone (IANA) can change at any time. Sign-up stores the browser's zone | `tests/emulator/region.test.ts` (3 tests); browser: KWD shop shows KWD 3.001; changing currency after entries shows "can only be changed before you record anything" |
| 3 | P1 | Phone numbers | +44 7911 123456 and Indian 79111 23456 are different people | Both reduced to the last 10 digits, so the second could never register, and sign-in could open the wrong shop | `normalizePhone` cut every number to 10 digits | `lib/phone.ts`, `lib/auth-validation.ts`, `lib/backup/format.ts` | Indian numbers keep the old 10-digit key, so existing accounts are unchanged; numbers written with another country code keep it | `tests/phone.test.ts`; emulator test signs both up and each signs into its own shop |
| 4 | P1 | Invoices | Retrying an invoice after a network drop returns the same invoice | Retry returned 409, which invites re-entering it by hand (a double bill) | Comparison depended on Firestore field order | `app/api/invoices/route.ts`, `lib/firestore-utils.ts` | Order-independent comparison (`stableJson`) | Emulator invoice tests 4/4 |
| 5 | P2 | Reports and Today | "Today" follows the shop's day | Followed whichever device asked, so a phone and a laptop in different zones disagreed on today's totals | Routes used device headers | `lib/time-context.ts`, `lib/auth.ts`, dashboard, analytics, report and expenses routes | Shop's stored zone wins; shops without one behave as before; no extra database read | `tests/business-day.test.ts` |
| 6 | P2 | Money display | An amount reads as one figure | At 1920 px "₹300.00" wrapped to "₹30 / 0.00" | CSS `overflow-wrap: anywhere` on figures | `app/ledger-theme.css` | Figures never wrap | 22 amounts checked at 320 and 1920 px, no wrap or overflow |
| 7 | P2 | Admin settings | Only known settings, with valid values | Any field and value could be written | No validation on PATCH | `app/api/admin/settings/route.ts` | Allow-list with per-field type checks; 400 with `field` | Unit and emulator tests |
| 8 | P2 | Push notifications | Dead device tokens are removed | Never removed, so sends kept failing | Looked up by the token as document id; ids are base64url | `app/api/notifications/send/route.ts` | Query `devices where token in` (chunks of 30) | Code review; the endpoint needs FCM to run end-to-end (not verified) |
| 9 | P3 | Party record | A reversal shows as cancelled | Reversal rows looked like live entries | Only `reversedBy` was checked | `components/dashboard/party-record.tsx` | Also checks `reversalOf` | Browser |
| 10 | P3 | Backup restore | Summary in the shop's currency | Always ₹ | Hard-coded symbol | `components/dashboard/drive-backup.tsx`, `app/api/vendor/import-data/route.ts` | Uses the shop currency returned with the summary | Type check; emulator backup tests |
| 11 | P3 | Admin settings copy | Describes what the switch does | Said maintenance mode affects vendor apps; they never read it | Copy | `app/admin/settings/page.tsx` | Copy corrected | Read in browser |

### Still open

| # | Sev | Feature | Problem | Suggested fix |
|---|---|---|---|---|
| A | P1 | Accounts | No password recovery (see decision) | SMS/WhatsApp or email code flow; the verify route exists but nothing issues codes |
| B | P1 | Admin | Shared admin password, no per-person accounts, no audit log | Per-admin sign-in plus an append-only `admin_audit` collection |
| C | P2 | Flutter app | Can't set currency or time zone; sends only a clock offset | Same settings screen, and send the IANA zone at sign-up |
| D | P2 | Invoices | A payment against a customer doesn't change the invoice's `status`, `paidAmount` or `balanceDue`. No screen shows these fields today, so it's latent | Allocate payments to invoices, or drop the fields from the API |
| E | P3 | Supplier bills | Status stays PENDING after payment (latent, not shown) | Same as D |
| F | P3 | Supplier bills | Same bill number on a different date is accepted without warning | Warn and ask to confirm |
| G | P3 | Errors | Amount errors read like developer messages | Plain-language messages |
| H | P3 | Cost | Admin stats read every shop; the sidebar overdue badge loads the full dashboard summary; lists are capped at 100 with no paging | Counters, a small badge endpoint, cursor paging |
| I | P3 | Sign-in page | Left half is an empty gradient (register shows an illustration) | Reuse the illustration |
| J | P3 | Maintenance | `lib/sync-service.ts` and `useFirestoreVendorStats` are unused | Remove |

## Ratings

| Area | Rating | Evidence |
|---|---|---|
| Financial calculations | PASS | Hand-checked table above, plus unit and emulator tests |
| Data integrity (append-only, idempotency) | PASS | Retries, double cancel, reversal and undo checked |
| Tenant isolation | PASS | Cross-shop attempts all 404; tampered token 401 |
| Subscription entitlements | PARTIAL | Server gates match the pricing copy; real store and web payments not run |
| International readiness | PARTIAL | Web fixed; Flutter open (C) |
| Account recovery | FAIL | Item A |
| Admin security | FAIL | Item B |
| Mobile responsiveness (web) | PASS | 320–1024 px sweep of 13 pages, plus 1440 and 1920 px |
| Visual consistency | PARTIAL | Light theme, 1280 px and admin pages not reviewed visually |
| Accessibility | NOT VERIFIED | Labels and roles read; no screen-reader or contrast audit |
| Performance and cost | NOT VERIFIED | No load measurements; item H noted from code |
| Production readiness | FAIL | Items A and B; hosting blocked; payments unverified |

## Checks run after the fixes

| Check | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint .` | exit 0 |
| `npm test` | 220 passed, 15 skipped (`tests/api.test.ts` needs a live `API_URL`) |
| Emulator suite (13 suites) | 84 of 84 passed |
| `npx next build` | passed |
| Flutter `analyze` and `test` | not re-run: no Dart files changed in this review (last run: no issues, 130 passed) |

## Synthetic test accounts (local emulator only)

These exist only in the local emulator and disappear when it stops.

- **Demo shop:** phone 9000000001, password in `scripts/dev/seed-emulator.ts`.
- **"Review Test Traders":** phone 9000000777, password `Kada-Review-Local-7731`.
- **"Kuwait Review Shop":** phone +965 5000 0777, same local password; KWD, Asia/Kuwait.
