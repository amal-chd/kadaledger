# Kada Ledger release and billing

## Google Play

The existing app is **Kada Ledger: Business Khata**, package `com.thekadaledger.app`. The production release observed in Play Console was **1.0.5 (8)**. The Flutter project is configured for **1.1.0 (9)** and Android API 36. The Play bundle inventory showed code 8 as the latest bundle when checked on 4 December 2026.

- Listing language is English (United Kingdom). Title is 27 characters. Short description is “Track customer credit, supplier dues, GST invoices and stock in one khata.”
- Use the [existing listing draft](https://play.google.com/console/u/0/developers/8635320907787944915/app/4974027736607572754/store-listings/default/edit). Keep the draft paired with the release so users see features they can open.
- The listing artwork is in `public/release/`. The feature graphic is 1024 × 500. The icon is 512 × 512. The four phone screenshots are 1080 × 1920. The four 7-inch screenshots are 1920 × 1080 and the four 10-inch screenshots are 2560 × 1440. The tablet images were rendered from the current Flutter screens using a demo shop. The upload ZIP is `release/kada-ledger-google-play-assets.zip`.
- Release notes (en-GB): “Track customer credit and supplier dues, issue GST invoices, and manage stock. Share PDF statements and WhatsApp reminders, and view the history of corrections to your ledger.”
- A [Data safety draft](https://play.google.com/console/u/0/developers/8635320907787944915/app/4974027736607572754/app-content/data-privacy-security) is saved with the account, billing, ledger and attachment disclosures. In **App content**, replace the old reviewer username with a working phone-and-password test account and confirm content rating, ads, target audience and financial features for the signed release. Use `https://ledger.thekada.in/legal/privacy` and `https://ledger.thekada.in/legal/delete-account`. Check the exact shipping build for what the SDKs collect and which permissions are merged.
- Use internal testing first. Check current users can update, sign in, retrieve existing records and attachments, and use invoicing, inventory and reports. Check Android 16 layouts and 16 KB requirements before production. [Target API policy](https://support.google.com/googleplay/android-developer/answer/11926878), [16 KB testing](https://developer.android.com/guide/practices/page-sizes), [listing asset requirements](https://support.google.com/googleplay/android-developer/answer/9866151).

### Android signing

Supply the **existing Play upload key**. If it cannot be recovered, use the [upload key reset in Play Console](https://play.google.com/console/u/0/developers/8635320907787944915/app/4974027736607572754/keymanagement). The new public certificate replaces the upload certificate after approval. Put the following settings in ignored `mobile/android/key.properties`, or use the equivalent environment variables. Keep the keystore outside the repository.

| Gradle property | Environment variable |
| --- | --- |
| storeFile | KADA_UPLOAD_KEYSTORE |
| storePassword | KADA_UPLOAD_STORE_PASSWORD |
| keyAlias | KADA_UPLOAD_KEY_ALIAS |
| keyPassword | KADA_UPLOAD_KEY_PASSWORD |

Build from `mobile/` after configuring the Play upload key:

```bash
flutter build appbundle --release
jarsigner -verify build/app/outputs/bundle/release/app-release.aab
```

Check the signed bundle’s certificate against the Play upload key certificate, and run `bundletool validate` and `bundletool dump config`. The config should report `PAGE_ALIGNMENT_16K`. The local validation build is unsigned. Play and Apple purchase verification use server credentials. The app requires no build-time billing keys.

## Pro plans

Kada Ledger’s ledger, invoicing, stock and core reports are available for free. Pro adds collections follow-ups, balance aging and comparison against the preceding reporting period. Both purchase channels use the signed-in Kada Ledger account. Web access is prepaid. Store subscriptions renew through the platform store until cancelled. Retain the existing access of verified legacy paid users.

### Razorpay web checkout

1. Replace rejected or expired test credentials in the staging environment. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` server-side. Use a dedicated webhook secret. Set `RAZORPAY_CHECKOUT_ENABLED=true` in staging.
2. Confirm the active monthly and yearly INR prices in the Firestore `plans` collection or admin plans screen. Checkout always checks the saved plan and exact amount in paise.
3. Configure `POST /api/payments/webhook` for `payment.captured` and `refund.processed`. Verify automatic capture in Razorpay. Test success, dismissal, browser closure before callback, delayed capture, duplicate delivery, and partial and full refunds. A full refund removes the refunded time from web access. Test refund and dispute handling in the merchant dashboard.
4. Repeat the dashboard configuration for live mode and use the matching live credentials and webhook secret in production. Turn on checkout only after the production account and pricing have been verified. [Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [webhook verification](https://razorpay.com/docs/webhooks/validate-test/).

### Direct Play Billing

1. Create a Google Cloud service account dedicated to billing. Enable the Google Play Android Developer API and grant the account access to Kada Ledger in Play Console, including order and subscription management. Store the service-account JSON in `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.
2. Attach the existing Play app to a Cloud Pub/Sub topic for real-time developer notifications. Grant the Google Play notifications publisher permission on that topic. Use a push subscription targeting `https://ledger.thekada.in/api/payments/store-webhook/play` with authenticated push enabled. Set `GOOGLE_PLAY_PUSH_AUDIENCE` to the exact configured audience and `GOOGLE_PLAY_PUSH_EMAIL` to the push identity email address. The endpoint verifies Google's OIDC signature, audience and service account.
3. Upload the signed billing-enabled bundle to internal testing. The Subscriptions page currently asks for a billing-enabled upload before it offers product creation. Once the upload is accepted, create the products and base plans below and confirm their prices and countries. Use the Play test notification feature before enabling `GOOGLE_PLAY_BILLING_ENABLED`.

| Product ID | Base plan ID | Billing interval |
| --- | --- | --- |
| kada_ledger_pro_monthly | monthly | Monthly |
| kada_ledger_pro_yearly | yearly | Annual |
| kada_ledger_pro_lifetime | none (one-time product) | Once |

The app binds the purchase to a pseudonymous Kada Ledger account UUID. The server fetches the Play purchase, updates access and acknowledges a valid paid purchase. Each notification is reconciled against the current Google Play subscription state. [Play billing lifecycle](https://developer.android.com/google/play/billing/lifecycle/subscriptions), [authenticated Pub/Sub push](https://cloud.google.com/pubsub/docs/authenticate-push-subscriptions).

### Direct Apple StoreKit 2

1. In App Store Connect, confirm the bundle ID matches the build (`in.thekada.kadaLedger`) for the [existing iOS app](https://apps.apple.com/in/app/kada-ledger/id6759220827). The public App Store ID is `6759220827`. The Account Holder must have an active Paid Apps Agreement and the required banking and tax details. Create `com.thekadaledger.pro.monthly` and `com.thekadaledger.pro.yearly` in one subscription group. Submit the first subscriptions with a new app version. [Apple purchase setup](https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/overview-for-configuring-in-app-purchases), [first submission](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase/).
2. Create an In-App Purchase API key in App Store Connect and set `APPLE_IAP_PRIVATE_KEY`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_BUNDLE_ID` and `APPLE_APP_ID` on the backend. Set the production App Store Server Notifications V2 endpoint to `https://ledger.thekada.in/api/payments/store-webhook/apple`.
3. Use an isolated backend with `ALLOW_STORE_SANDBOX=true` for TestFlight and Play license tests. Point those builds and sandbox notifications at the isolated backend. For App Review of the shipping iOS binary, set `APPLE_IAP_REVIEW_VENDOR_ID` to the ID of a dedicated demo account with no real business records and give App Review that account through App Store Connect. That account can buy and restore with Apple’s sandbox while checkout is disabled for the public. Keep `ALLOW_STORE_SANDBOX` off on production and clear the review vendor setting after review. Enable `APPLE_IAP_ENABLED` for customers once the products are available and the verification tests pass. [App Review sandbox purchases](https://developer.apple.com/help/app-review/before-submitting-for-review/configure-in-app-purchases/).
4. On both stores, test purchase, cancelled checkout followed by another checkout, pending payment completed while the app is closed, restore on a new device, renewal, cancellation, grace period, refund and expiry. Confirm access appears on the web for the same vendor. On iOS, Restore purchases syncs with the App Store and may prompt for authentication. [App Store Server API](https://developer.apple.com/documentation/appstoreserverapi), [App Store Server Notifications](https://developer.apple.com/documentation/appstoreservernotifications).
