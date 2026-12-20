# Kada Ledger — mobile app (Flutter)

iOS and Android app for merchants:
- **Khata:** customers (money owed to you) and suppliers (money you owe), with due dates and overdue tracking
- **Entries:** credit given / payment received, purchase on credit / payment made, with **undo as a visible reversal** (never a silent delete)
- **Statements:** PDF built on the device with opening balance, running balance and closing balance, shared via any app
- **Reminders:** WhatsApp message with the balance, due date and a **UPI pay link** (INR, when the business has a UPI ID)
- **Home, reports, settings:** to collect, you owe, overdue, today's activity, date-range reports, UPI ID, theme
It talks to the existing Next.js API; there is no separate mobile backend.

## Run it locally (no real Firebase needed)

```bash
# 1. In the repo root: Firestore emulator + seeded demo shop + API on http://localhost:3100
npm run dev:local

# 2. In mobile/: build and run on a simulator (debug builds default to localhost:3100)
flutter run
```

The demo login is in `scripts/dev/seed-emulator.ts` (emulator only).

Point at another backend with `--dart-define=API_BASE_URL=https://…`. Release builds default to `https://ledger.thekada.in`.

## Structure

```
lib/
  app/        providers (Riverpod), router (GoRouter, auth redirects), theme tokens
  core/       Money (integer minor units), API client, session store (Keychain), shared widgets
  data/       models parsed from the real API JSON, LedgerRepository (every API call)
  features/   auth, dashboard, customers (list/detail/form/picker), entries (list + entry sheet), reports, settings
```

## Turn on Google and Apple sign-in

Phone and password works without any of this.

**Google.** Release builds hide the button until both ids are set.

1. In Google Cloud, create three OAuth client ids: Web, iOS (bundle `in.thekada.kadaLedger`) and Android (package `com.thekadaledger.app` with the SHA-1 of the signing key; add Play's app-signing SHA-1 too).
2. In `lib/core/config.dart`, set `googleIosClientId` to the iOS id and `googleServerClientId` to the Web id.
3. In `ios/Runner/Info.plist`, add the reversed iOS client id as a URL scheme. Google's SDK stops the app without it.
4. On the server, set `GOOGLE_SIGN_IN_CLIENT_IDS` to the accepted client ids, separated by commas.

**Apple** (iOS only). Turn on Sign in with Apple for the App ID in the Apple developer account, and deploy the server routes.

## Rules the code follows

- Money is `int` minor units. API numbers are converted through their exact decimal text, never by multiplying a double. User input is parsed strictly (no commas, no excess decimals).
- Every credit/payment carries an `Idempotency-Key`: one per entry attempt, kept on retryable failures, so a retry after a timeout cannot post twice. Success is shown only after the server confirms.
- Entries with an unknown `type` are dropped, never guessed into a direction.
- Every screen has loading, empty and error (with retry) states. Light and dark themes; brand surfaces meet WCAG AA contrast.
- Number and date formats follow the device locale (e.g. en_IN lakh grouping).

## Tests

```bash
flutter analyze && flutter test
```

## Not built yet

Offline queue / local database (Drift), push notifications, invoice screens, translations (strings are English; formats are localised), Unicode fonts in PDFs (names in Devanagari/Malayalam/Arabic render as boxes today), attachments, app lock.
