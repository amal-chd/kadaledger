# Ledger rules and invariants

21 December 2026 · Applies to this local revision

## Scope and money

The business owns a customer credit book, a supplier book, invoices, expenses, inventory and selected journal workflows. Customer credit increases the amount owed to the shop. A customer payment decreases it. A supplier purchase increases the amount the shop owes. A supplier payment decreases it. A negative party balance is an advance. Partial and excess payments are valid. An unallocated customer payment does not settle a specific invoice automatically.

| Measure | Definition |
|---|---|
| Amount to collect | Sum of positive customer balances |
| Advances received | Absolute sum of negative customer balances |
| Net customer balances | Amount to collect less advances received |
| You owe suppliers | Sum of positive supplier payables |
| Restated credit less collections | Active credits less active payments in the period. DEBIT is a legacy payment |
| Admin daily volume | Active credits plus active payments in each currency. This measures activity |
| Closing balance | Opening balance plus signed entries through the end of the statement, including both sides of corrections on their actual dates |

Enter plain positive decimal amounts with valid currency precision for credits and payments. Entries are capped at one trillion major units. Signed bank balances are permitted. Use the Money engine and integer minor units. For example JPY 1, INR 0.01 and KWD 0.001 each represent one minor unit. No implicit currency conversion. Legacy projections use half-even conversion where specified by Money. The invoice engine separately determines line, tax and optional invoice rounding. A display number or a formatted PDF is never the posting input.

Firestore retains `amount`, `balance` and `currentPayable` for old readers. New entries and party balance mutations persist exact decimal strings in `amountMinor`, `balanceMinor` and `currentPayableMinor`. The transaction reads the current party, rejects divergent projections and checks that the new balance can round-trip through the legacy number. Old data upgrades on a successful mutation. The old vendor counters still use numeric increments. They can drift and are unsuitable for reconciliation, including the profile's compatibility total. Reconcile against party balances, history and any posted journal.

## Corrections and dates

A correction creates an opposite record with a deterministic ID and links both rows. Undoing the reversal is refused. Repeating an accepted undo returns the existing record. Customer reversals require the original mirror. A tracked customer writes its outbox event in the same transaction. A posted supplier bill can be undone only when the bill, original unpaid amount and journal agree. The opposite journal swaps debits and credits.

Activity totals restate the period by excluding both the original and reversal even when the dates differ. Statements show both movements in chronological context. For example, a 100 credit in November undone in December contributes zero to restated November credit and zero to December collections. An as-posted November statement can still show a closing balance of 100. Never use restated activity alone to reconstruct a historic balance.

Dates must be real calendar dates in YYYY-MM-DD form where a day is required. Period queries include the first local midnight and exclude the midnight after the last day. They read Firestore timestamps, numeric milliseconds and ISO strings with offsets. The web sends client zone information. Flutter sends its current UTC offset. That fallback cannot reconstruct every historical daylight saving transition. Collections can also use the saved business zone. Verify these contexts for shops operating across time zones. The previous-period comparison is Pro or trial only, with a maximum of 366 days.

## Posting and retries

- Generate one key for one intended entry. Reuse it if confirmation is lost. A different amount, direction, customer or conflicting supplied note or date must fail. Some older clients omit optional notes on retry. Both customer copies must agree. A different shop always has its own scope.
- Customer changes, history copies and applicable outbox events commit together. Duplicate phone checks use the same transaction as creation or update. Contact matching still uses a legacy phone suffix and needs international migration.
- An invoice retry must match its customer, currency, dates, note, lines, GST data and total. Invoice cancellation requires a reason, the original financial records and no applied payment. Restore only documented SALE movements. New invoices record the stock line indexes. Historical invoices without this manifest cannot prove that every sale record survived. Invoice corrections use cancellation subject to the supported workflow. Tax filing eligibility requires separate review.
- A new supplier bill is identified by supplier, case-normalized bill number and date, with an optional request key. Conflicting payloads are refused. Reused numbers in earlier randomly keyed records still need a duplicate review. Expense retries also compare the date, category, mode and note.
- A timeout, malformed response or missing receipt is unconfirmed. Check history before starting a new action. A successful UI transition alone is insufficient proof of a financial posting.

## Access, removals and backup

Access requires a verified vendor token for the matching business and an existing unsuspended account at the same session version. Legacy tokens start at version zero. A password change rotates the version and supplies a replacement token. Protected API handlers use the signed subject. The server SDK requires independent authorization checks. Direct merchant access is denied in the local Firestore rules. Authenticated pricing reads remain allowed.

The existing commercial model is preserved. A seven-day trial requires explicit valid dates. Active web, store and legacy grants are evaluated by the current entitlement resolver. An admin grant cannot bypass a suspension. Expiring one billing source should preserve other valid grants. Provider behavior needs sandbox verification.

A settled customer can be removed only when the mirrored history is consistent and each side has at most 220 rows. The contact and redundant customer rows are removed. The vendor copies retain amounts, IDs and notes with the contact snapshot cleared. Notes, invoices and previous exports may still identify a person. A settled supplier with entries becomes a contact-free archive so the subtree remains available for JSON backup. Its statement disappears from the active list. Save a needed statement first.

Account closure returns HTTP 202. The transaction removes sign-in access, matching phone ownership, linked identities and device records and creates an `account_closures` record for retention review. More than 450 combined identity and device links block the operation. Financial records, attachments, subscription records and other subcollections are **not purged**. No automatic retention worker or external subscription cancellation is implied.

JSON restore is additive and scoped to the signed-in business. Imported currency must agree where supplied. Attachment paths must match the current business. Export excludes internal queues, secrets and retry keys. A metadata export does not copy storage objects. Create-only groups protect balance changes and check account, tracking and cutover state again at commit. Large restores can span transactions. After interruption, re-plan against current state and reconcile before resuming. Legacy CSV has less information than JSON. Neither format is a full disaster recovery image.
