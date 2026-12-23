# Flutter screen comparisons

These are unmodified test-engine screenshots from `mobile/test/adaptive_layout_test.dart` using the existing demo shop. Open the pairs at original size. They are layout evidence only. The fixture serves the same recorded transactions for different report dates, so its chart may include days outside the displayed range. Separate route tests check the actual date filters.

| Logical width | Screen | Before | After |
|---|---|---|---|
| 320 | Home | [Before](before/small_phone_home.png) | [After](after/small_phone_home.png) |
| 360 | Sign-in | [Before](before/width_360_welcome_login.png) | [After](after/width_360_welcome_login.png) |
| 390 | Home | [Before](before/phone_home.png) | [After](after/phone_home.png) |
| 390 | Reports | [Before](before/phone_reports.png) | [After](after/phone_reports.png) |
| 390 | Reports, dark, 2× text | [Before](before/big_text_phone_reports.png) | [After](after/big_text_phone_reports.png) |
| 430 | New invoice | [Before](before/width_430_invoices_new.png) | [After](after/width_430_invoices_new.png) |
| 768 | Reports | [Before](before/width_768_reports.png) | [After](after/width_768_reports.png) |
| 1024 | Home | [Before](before/width_1024_home.png) | [After](after/width_1024_home.png) |
| 1280 | Customers | [Before](before/width_1280_customers.png) | [After](after/width_1280_customers.png) |
| 1440 | Expenses | [Before](before/width_1440_expenses.png) | [After](after/width_1440_expenses.png) |
| 1920 | Reports | [Before](before/width_1920_reports.png) | [After](after/width_1920_reports.png) |

The visible changes are intentionally focused on the balance card, shared surfaces, report wording and chart scope. Unchanged screens are retained as regression references. Captures at desktop widths show the Flutter layout. Browser output is still unverified.
