# Changelog

## Unreleased, branch `product-quality` (not committed, not deployed)

Prices and plans are unchanged (₹149 / ₹1,499 / ₹7,999). No posted entry is deleted or rewritten. Corrections are still reversals.

### Independent review, 23 December (see INDEPENDENT_REVIEW.md)

- Settings has a new "Currency and time zone" sheet. The currency can change only before anything is recorded; the time zone can change at any time. New web sign-ups store the browser's time zone.
- "Today", reports and expenses follow the shop's own time zone when it has one, not the time zone of the device asking.
- Phone numbers written with a country code other than +91 keep that code, so they no longer collide with Indian numbers. Indian numbers and existing accounts are unchanged.
- The backup restore summary uses the shop's currency instead of always showing ₹.

### Money and records

- Customer and supplier balances are now updated from exact minor units read inside the same transaction (`balanceMinor`, `currentPayableMinor`), instead of floating-point increments. A balance that disagrees with its exact copy is refused, not guessed (`lib/ledger/balances.ts`).
- Removing a customer re-checks the balance under the same lock and keeps the shop's copy of the history, so reports no longer change after a removal.
- Invoices and supplier bills must use the business currency. Impossible dates such as 31 February are refused.
- Supplier bills are protected against double submission. Undoing a bill's purchase also reverses its journal entry, or neither happens.
- Invoice retries must match the original invoice (customer, dates, notes, lines, tax and total), not only the total. A retry compares a stable JSON form, so a genuine retry is accepted.
- Reversals and invoice cancellations use the business time zone for their date.

### Accounts and security

- Changing a password signs out every other session (`sessionVersion` in the token, checked on each request).
- A suspended or closed account can no longer use an old token.
- Closing an account revokes access, frees the phone number and removes sign-in links in one transaction. Financial records are kept for a retention review (`account_closures`), as the deletion page already describes.
- The vendor sign-in route no longer accepts "admin" with the admin password. Admins use `/admin/login`, which has stricter rate limits.
- Admin settings accept only known fields with checked types.
- Push tokens that providers report as invalid are now actually removed. Before, cleanup looked them up under the wrong document id.
- The fallback that scans every account's phone number at sign-in reads only the phone field, and can be turned off with `DISABLE_LEGACY_PHONE_SCAN=true` after the phone key backfill.

### Screens

- Shared panels and cards use smaller radii and lighter shadows. Inputs show a visible focus outline. Touch targets are at least 44 px on touch screens, and animation is reduced when requested.
- Money amounts in lists never break across lines.
- In customer and supplier history, the original and its reversal are both shown as cancelled.
- The admin maintenance switch now says what it does: it shows a notice in the admin panel, and vendor apps do not read it yet.
- Flutter: dashboard and report wording, the balance card, and input formatting for amounts.

### Tests

- New unit suites for ledger quality, ledger routes and dashboard UI. New emulator test proving vendor sign-in cannot open the admin panel. Flutter activity test.
