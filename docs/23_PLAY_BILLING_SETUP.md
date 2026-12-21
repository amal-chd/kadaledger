# 23 — Google Play subscriptions: go-live checklist

Status on 5 Dec 2026: the purchase code in the app and server is complete and tested, but **nobody can subscribe yet**:

| Blocker | Where | Who |
|---|---|---|
| Live build is 1.0.5 (code 8, 18 Jun 2026), which has no billing code. Play won't let you create subscriptions until a build with the billing permission is uploaded. | Play Console | Upload 1.1.0 (code 9) |
| No upload keystore on the dev Mac (`mobile/android/key.properties` missing), so a Play-ready release can't be built here. | Local | Owner |
| Play shows an "urgent issue with one or more of your payments accounts". Subscriptions can't be sold until the payments profile is in good standing. | Play Console → Setup → Payments profile | Owner |
| Production server has no `GOOGLE_PLAY_*` settings, so the app shows "Store purchases are currently unavailable". | Vercel project `kadaledger` | Owner |
| No subscription products exist yet. | Play Console → Monetize → Subscriptions | After the upload |

## Plans

Everything a free user can do today stays free: customers, entries, suppliers, invoices, GST, inventory, statements, PDF/CSV export and backup. Pro adds to it; it never takes anything away.

| | Free | Pro |
|---|---|---|
| Customers, suppliers, entries | Unlimited | Unlimited |
| Statements, PDF and CSV, WhatsApp reminders, invoices, GST, stock, backup | ✓ | ✓ |
| Collection follow-ups (schedule, edit, "due today" list) | — | ✓ |
| Overdue ageing (1–30, 31–60, 61+ days overdue) | — | ✓ |
| Compare credit and collections with the previous period | — | ✓ |

Prices are agreed: ₹149 a month, ₹1,499 a year, ₹7,999 once for lifetime. Product IDs are fixed in code (`lib/payments/store-payments.ts`, `mobile/lib/features/subscriptions/native_purchases.dart`). Prices are not: the app shows whatever Play returns.

| Product ID | Base plan ID | Period | Price (INR, agreed 21 Dec 2026) |
|---|---|---|---|
| `kada_ledger_pro_monthly` | `monthly` | 1 month, auto-renewing | ₹149 |
| `kada_ledger_pro_yearly` | `yearly` | 1 year, auto-renewing | ₹1,499 (about 16% less than 12 × ₹149) |

Lifetime access is a **one-time product**, not a subscription, and works on Android only: product ID `kada_ledger_pro_lifetime`, non-consumable. Price: ₹7,999.

The app only offers the base plan itself (`offerId == null`). Don't rely on introductory offers or free trials until the app is changed to show them.

## Steps, in order

1. **Fix the payments profile warning** (Play Console home → notification of 29 Nov).
2. **Release signing: new upload key (the old one is lost).** The app uses Play App Signing, so Google holds the key that signs what users install. Only the upload key is replaced; existing users update normally.
   1. Create the new key and keep it **outside the repo**, with a backup (password manager, second drive):
      ```bash
      mkdir -p ~/keys && keytool -genkeypair -v -keystore ~/keys/kada-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
      ```
   2. Export its public certificate:
      ```bash
      keytool -export -rfc -keystore ~/keys/kada-upload.jks -alias upload -file ~/keys/kada_upload_certificate.pem
      ```
   3. Play Console → Kada Ledger → Test and release → App integrity → App signing → **Request upload key reset** → "I lost my upload key" → upload `kada_upload_certificate.pem`. Google usually approves within a few days and emails the time the new key starts working; uploads signed with it are refused until then.
   4. Create `mobile/android/key.properties` (git-ignored; never commit it):
      ```properties
      storeFile=/Users/<you>/keys/kada-upload.jks
      storePassword=<your password>
      keyAlias=upload
      keyPassword=<your password>
      ```
      or set `KADA_UPLOAD_KEYSTORE`, `KADA_UPLOAD_STORE_PASSWORD`, `KADA_UPLOAD_KEY_ALIAS`, `KADA_UPLOAD_KEY_PASSWORD`.
3. **Build and upload 1.1.0 (code 9):**
   ```bash
   cd mobile && flutter build appbundle --release
   ```
   Upload `build/app/outputs/bundle/release/app-release.aab` to **Internal testing** first.
4. **Create the two subscriptions** with the IDs and base plans above: auto-renewing, all countries you sell in, then **Activate** each base plan. For lifetime access, create `kada_ledger_pro_lifetime` under Monetize → One-time products and activate it.
5. **Server access to Play:**
   - Google Cloud (the project linked in Play Console → Setup → API access): enable the *Google Play Android Developer API*, create a service account, then in Play Console → Users and permissions invite that account with *View financial data* and *Manage orders and subscriptions* for Kada Ledger.
   - Real-time notifications: create a Pub/Sub topic, grant `google-play-developer-notifications@system.gserviceaccount.com` *Pub/Sub Publisher* on it, and set it under Monetize → Monetization setup → Real-time developer notifications. Choose notifications for subscriptions, voided purchases **and all one-time products**, or lifetime refunds won't remove access. Add a **push** subscription to `https://ledger.thekada.in/api/payments/store-webhook/play` with authentication on (a service account for the OIDC token, audience = that URL).
6. **Vercel → kadaledger → Environment variables (Production)**, then redeploy:
   - `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` = the service account key JSON (paste it yourself; never commit it)
   - `GOOGLE_PLAY_PUSH_AUDIENCE` = the audience set on the push subscription
   - `GOOGLE_PLAY_PUSH_EMAIL` = the push subscription's service account email
   - `GOOGLE_PLAY_BILLING_ENABLED` = `true`
   - for testing only: `ALLOW_STORE_SANDBOX` = `true` (remove before launch; otherwise test purchases are refused)
7. **Test with licence testers** (Setup → License testing) on the internal track: buy monthly, check Pro unlocks; cancel, check access lasts to the end date; Restore purchases on a reinstall; buy on one Kada account and try to restore on another (must be refused).
8. Remove `ALLOW_STORE_SANDBOX`, then promote 1.1.0 to Production.

## How it works (for reference)

App buys through Play with the vendor's account token → `POST /api/payments/store-sync` checks the token with the Play Developer API, binds it to the vendor, saves it in `store_purchases`, acknowledges it, and sets `vendors/{id}.storeBilling` → Pro unlocks. Renewals, cancellations, refunds and holds arrive at `/api/payments/store-webhook/play` and update the same record. A purchase can never be moved to a different Kada account.
