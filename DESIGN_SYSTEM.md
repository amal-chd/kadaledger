# Kada Ledger design system

23 December 2026 · Product screens on the web and Flutter

The first decision on Home is whom to collect from or pay. A single headline shows positive receivables. Advances sit alongside the customer count. Payables have their own line. The report answers a different question by showing credit less collections over the selected dates. Avoid calling that profit or cash flow.

## Shared choices

| Role | Light | Dark or on ink | Use |
|---|---|---|---|
| Paper | #F6F2EE | #120E0C | App background |
| Panel | #FFFFFF | #1E1815 | Lists, chart containers, grouped settings |
| Ink | #231813 | Warm light foreground | Headlines and primary surfaces |
| Terracotta | #B84A22 | #EF9470 on mobile | Selected destinations and primary controls |
| Credit | #BF2B2B | #FF9A8E on mobile | Money owed to the business |
| Collected | #14744A | #7FE3AE on mobile | Payment received |
| Warning | #9A5200 | Theme warning foreground | Supplier obligations and limits |

The web uses the scoped palette in `app/ledger-theme.css` and primitives in `components/dashboard/ui.tsx`. Flutter uses `mobile/lib/app/theme.dart`, `mobile/lib/core/widgets/premium.dart` and the adaptive shell. Spacing increments are 4, 8, 12, 16, 24 and 32. Main panels use an 18 px radius and balance cards 22 px. The web and Flutter cards use the same fine ruled surface and a lighter shadow. Avoid stacking cards inside list rows.

- Use one page title, a clear balance label, a large currency value and short secondary labels. Web body and display fonts come from Inter and Outfit. Mobile uses platform typography. The Flutter test harness loads Roboto and Material Icons.
- Use tabular figures. An amount in a list row never wraps: give the label the flexible space and let it truncate instead. Never abbreviate a posted amount to fit. An arrow, direction label or correction label must carry the meaning alongside color.
- Use `Hero`, `HeroPill`, `Row`, `EntryRow`, `DayBars`, `Spinner` and `LoadError` on the web. Use the matching ink headline, money text, list tiles and state widgets in Flutter. Disable links to removed contacts. Retain corrected entries with explicit status.
- Provide a visible keyboard focus outline, including on inputs. The product theme targets 44 px on coarse pointers and reduces CSS movement when requested. Long charts can scroll within their own area. Supply accessible text for both series.
- A missing service response is an error with an action. A successful empty response can show onboarding. Keep the first useful action near its explanation. Only offer the UPI setup step in INR. Explain the Pro requirement before sending someone to billing.
- Hide amounts on Home across the headline, advances, thresholds, supplier figures, recent amounts and chart text. The existing control is scoped to Home. Relative bar heights, names and activity can still be visible. It is unsuitable for hiding the whole screen.
- Use the 7-day chart for recent context. Longer report charts show up to 14 active days. The totals cover the entire selected period. History may include corrections excluded from the totals.

## Layout and review

Flutter uses bottom navigation on compact portrait screens and a side rail or expanded sidebar as space permits. List and detail panes separate on large screens. On web, Home pairs actions and activity with collections, stock and supplier obligations when two columns fit. Let tables scroll within their container. Keep the main control reachable with large text and a keyboard.

The retained [screen pairs](docs/quality/README.md) show real Flutter renders with demo data. Check the narrow phone headline, large-text report, invoice form and wide split view first. At 320 px, users scroll to see the rest of the chart. The date presets scroll horizontally. At 2× text size they occupy appreciably more space. These are explicit tradeoffs to keep the amount readable.

The admin and marketing surfaces retain independent themes. The changes to admin concentrate on monetary labels, scope of CSV export, errors, confirmations and actual usage counts. Full web visual review, TalkBack, VoiceOver, contrast across every state, RTL, keyboard and native platform sheets are still open.
