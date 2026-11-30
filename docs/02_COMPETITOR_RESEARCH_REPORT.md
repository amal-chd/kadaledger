# Competitor Research — verified (2026-11-22)

**Supersedes** the unverified 2026-11-20 draft of this file. Every capability below is backed by a source listed at the end. Where sources disagree, that is stated. "Not found" means the research did not find evidence; it does not prove the feature is absent. Aggregator listings (Capterra, G2, Techjockey) are indicative, not authoritative; vendor pages are promotional.

## 1. Who Kada Ledger competes with

| Segment | Products | What they are |
|---|---|---|
| **Digital khata (core market)** | Khatabook, OkCredit | Free mobile credit ledgers for shopkeepers: customer (and supplier) balances, reminders, statements |
| **SME billing (India)** | Vyapar, myBillBook | GST invoicing, inventory, e-way bills; free mobile tier, paid desktop/pro plans |
| **SMB accounting (international)** | Wave, QuickBooks Online, Xero | Full bookkeeping: invoicing, bank feeds, reconciliation, reports; USD pricing |

## 2. Capability matrix (core ledger features)

| Capability | Khatabook | OkCredit | Vyapar | myBillBook | Wave / QBO / Xero | **Kada Ledger (today)** |
|---|---|---|---|---|---|---|
| Customer ledger (credit/payment) | ✓ | ✓ | ✓ | ✓ | ✓ (AR) | ✓ |
| **Supplier ledger** | ✓ (listing) | ✓ ("supplier khata") | ✓ | ✓ | ✓ (AP) | **Built this round** |
| **PDF statement** | ✓ PDF/Excel reports | ✓ "statement PDF" | ✓ | ✓ | ✓ | **Built this round** |
| Reminders via WhatsApp/SMS | ✓ incl. bulk | ✓ automatic SMS + WhatsApp | ✓ | ✓ (higher tiers) | email | Manual WhatsApp (own phone) |
| **Due dates** | not found | ✓ (auto reminder on due date) | ✓ | ✓ | ✓ | **Built this round** (no automatic sending) |
| **Pay link in reminder** | not found | ✓ UPI QR, auto-posts to khata | ✓ | ✓ | ✓ card links | **UPI link built this round** (no auto-posting: needs a gateway) |
| Undo / correct an entry | (edit/delete) | (edit/delete) | ✓ | ✓ | journal reversal | **Built this round as a reversal with audit trail** |
| Attachments on entries | ✓ | not found | ✓ | ✓ | ✓ | Not yet |
| Works offline | not found | ✓ (claimed; reviewers report needing internet) | ✓ | ✓ | ✗ | Not yet |
| Indian languages | multiple | 11 | multiple | multiple | ✗ | Not yet (formats localised, text English) |
| GST invoicing / e-way bill | ✗ (not a GST system per one source) | ✗ | ✓ | ✓ | n/a | Invoices API only; no GST returns |
| Inventory | Capterra lists it | ✗ | ✓ (sources conflict) | ✓ | partial | Not yet |
| Double-entry ledger | not found | not found | partial | partial | ✓ | ✓ (Postgres, DB-enforced) |
| Bank reconciliation | ✗ | ✗ | ✗ | ✗ | ✓ | Not yet |
| Exact money (no float drift) | not found | not found | not found | not found | not found | ✓ (verified in tests) |

## 3. Pricing signals

- **Khatabook / OkCredit:** free core app; OkCredit FAQ describes a free Basic plan with the essentials.
- **Vyapar:** mobile app free on a single device; desktop about ₹3,399/year (aggregators; tiers change often).
- **myBillBook:** about ₹199/month entry; roughly ₹291–₹333/month billed yearly for upper tiers (sources conflict).
- **Wave:** free starter tier, paid about $19–20/month. **QuickBooks Online:** Simple Start about $38/month. **Xero:** sources range $15–$90/month.

Implication: the khata segment is free at the entry level. Kada Ledger must be free for the core ledger and charge for multi-user, multi-business, automation and integrations.

## 4. What users complain about (opportunities)

| Complaint | Source | Kada Ledger response |
|---|---|---|
| Needs internet to save entries (OkCredit) | Techjockey reviews | Offline queue with idempotent sync, already safe on the server side — **next priority** |
| Weak reports ("can not check all over reports", Khatabook) | G2 review | Date-range reports, PDF statements; add CSV/Excel export |
| No tutorial for new users (Khatabook) | G2 / Capterra reviews | First-run onboarding and empty states that teach |
| App update failures (Khatabook) | Indus App Store review | Release discipline, CI (P0-01) |

## 5. Where Kada Ledger can win

1. **Trust:** a real double-entry ledger with immutable history and corrections as visible reversals, not silent edits. No khata competitor documents this.
2. **Correctness:** exact money everywhere; no "₹0.01 off" disputes.
3. **International from day one:** currency-aware precision (JPY, KWD), locale formats, and an RTL-capable UI. The khata apps are India-only.
4. **Growth path:** khata simplicity first, with suppliers, invoices, ledger reports and multi-user without switching apps.

## 6. Recommended build order (after this round)

1. Offline queue (local DB + idempotent sync).
2. Languages: Hindi, Malayalam, Tamil, Arabic (RTL), with native-speaker review.
3. Automatic reminders on due dates (WhatsApp Business API / SMS provider: owner decision and accounts needed).
4. Payment gateway collection with auto-posting (Razorpay/UPI; extends the existing provider code).
5. Attachments (bill photos), CSV/Excel export, app lock.
6. GST invoicing and inventory (to compete with Vyapar/myBillBook), staff roles, multi-business.

## Sources

- [Khatabook on Capterra](https://www.capterra.com/p/197475/KhataBook/) · [Khatabook on G2](https://www.g2.com/products/khatabook/reviews) · [Khatabook App Store listing](https://apps.apple.com/us/app/id6633420817) · [Khatabook alternatives 2026 (GeekChamp)](https://geekchamp.com/?p=250910) · [Khatabook on Indus App Store](https://www.indusappstore.com/ratings-and-reviews/com.vaibhavkalpe.android.khatabook/) · [Kimola Play review analysis](https://kimola.com/reports/unlock-key-insights-khatabook-app-user-feedback-report-google-play-hi-148328)
- [OkCredit homepage](https://okcredit.in/en/) · [OkCredit payment reminders](https://okcredit.in/payment-reminder-app) · [OkCredit FAQ](https://okcredit.in/faq) · [OkCredit usage guide](https://okcredit.in/blog/how-to-use-okcredit-application-and-its-benefits) · [OkCredit on Techjockey](https://www.techjockey.com/reviews/okcredit) · [Khatabook vs OkCredit (Techjockey)](https://www.techjockey.com/compare/khatabook-vs-okcredit)
- [Vyapar on Capterra](https://www.capterra.com/p/180579/Vyapar/) · [Vyapar on GetApp](https://www.getapp.com/finance-accounting-software/a/vyapar/) · [Vyapar on SoftwareSuggest](https://www.softwaresuggest.com/vyapar)
- [myBillBook pricing (Capterra)](https://www.capterra.com/p/202732/FloBooks/pricing/) · [myBillBook pricing (TrustRadius)](https://www.trustradius.com/products/mybillbook/pricing) · [myBillBook on GoodFirms](https://www.goodfirms.co/software/mybillbook) · [myBillBook pricing page via eChai](https://echai.ventures/startingup/r/mybillbook-pricing-plans--t5-su-tools-money-r004)
- [Wave vs QuickBooks (NerdWallet)](https://www.nerdwallet.com/business/software/learn/wave-vs-quickbooks-online) · [Wave/Xero/QBO on G2](https://www.g2.com/compare/wave-vs-xero-vs-quickbooks-online) · [Xero vs Wave (Capterra)](https://www.capterra.com/compare/120109-178021/Xero-vs-Wave-Apps) · [Wave alternatives 2026 (TechRepublic)](https://www.techrepublic.com/article/wave-accounting-alternatives-2/)
