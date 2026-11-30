# FLUTTER MOBILE ARCHITECTURE SPECIFICATION: KADA LEDGER

**Author:** Senior Flutter Architect & UI/UX Design Director  
**Target Engine:** Flutter 3.44.8 / Dart 3.12.2 (iOS & Android)  
**Product:** Kada Ledger Mobile (KadaVerse)  
**Date:** November 2026

---

## 1. Architectural Philosophy: Feature-First Clean Architecture

Kada Ledger Mobile is structured using **Feature-First Clean Architecture**. This decouples business logic from UI widgets, isolates platform-specific implementations, and guarantees predictable testability.

```
mobile/lib/
├── app/
│   ├── app.dart                   # Root MaterialApp with theme & router
│   ├── router/                    # GoRouter configuration & route guards
│   └── theme/                     # Kada Luxury Theme System (Terracotta & OLED)
├── core/
│   ├── accounting/                # Client-side monetary integer math & formatters
│   ├── database/                  # Drift (SQLite) database & migrations
│   ├── network/                   # Dio HTTP client, interceptors, auth token refresh
│   ├── sync/                      # Offline mutation queue & synchronization engine
│   └── utils/                     # Date, phone, and currency helpers
└── features/
    ├── dashboard/                 # Financial metrics, charts, quick actions
    ├── customers/                 # Customer directory, AR subledger, profiles
    ├── suppliers/                 # Supplier directory, AP bills, payables
    ├── transactions/              # Rapid transaction entry, numeric pad, swipe action
    ├── invoices/                  # Invoice creator, PDF preview, sharing
    ├── banking/                   # Bank accounts, statement imports, reconciliation
    ├── inventory/                 # Stock levels, barcode scanner, SKUs
    ├── reports/                   # P&L, Balance Sheet, Cash Flow, Aging
    └── settings/                  # Multi-business, currency, staff, security
```

Each feature folder is strictly partitioned into three layers:
- **`data/`:** Data sources (remote Dio API, local Drift DAO), DTO models, and repository implementations.
- **`domain/`:** Pure Dart entities, value objects, and business use-cases. No Flutter UI dependencies.
- **`presentation/`:** State management (Riverpod StateNotifiers / AsyncNotifiers), UI screens, and reusable widgets.

---

## 2. Visual Design System Implementation (Matching Reference Images)

The Flutter mobile application directly implements the four uploaded luxury reference styles:

```
+-----------------------------------------------------------------------------------+
| REFERENCE DESIGN PALETTE                                                          |
|                                                                                   |
| [TERRACOTTA LUXE] (Light/Warm)     [OBSIDIAN OLED] (Dark Mode)     [COBALT GLASS] |
| Primary:    #D9653B (Terracotta)   Background: #0B0E14 (Obsidian)  Header: #1E3A8A|
| Cream Base: #FBF8F5 (Alabaster)    Surface:    #151B26 (Dark Slate)Card:   #2563EB|
| Secondary:  #E8926F (Coral Warm)   Accent Dot: #EF4444 (Coral Red) Glow:   #3B82F6|
| Accent:     #F3C99F (Sandstone)    Accent Seg: #E2E8F0 (Off White) Glass:  rgba(..|
+-----------------------------------------------------------------------------------+
```

### 2.1 The Signature Quick-Action Header & Circular Pills
Directly matching Image 1 (`media_1795186333381_c3c91d79.jpg`):
- Large, bold wallet/business balance display (e.g., `\$23,867` / `₹2,38,670`) with subtle wallet/branch ID badge and 1-tap copy icon.
- **4 Circular Quick Action Buttons:**
  1. `[ ↙ ]` **Receive:** Record incoming customer payment or deposit.
  2. `[ ↗ ]` **Send:** Record supplier payment or outgoing expense.
  3. `[ ⇄ ]` **Transfer:** Inter-account or inter-branch transfer.
  4. `[ + ]` **Add:** Create new invoice, customer, or transaction.
- Curved Alabaster/White bottom sheet sliding over the warm terracotta header with rounded top corners (`BorderRadius.vertical(top: Radius.circular(32))`).
- Segmented Pill Tab Bar: `[ My Assets / Accounts ]  [ Recent Transactions ]` with a smooth animated sliding capsule indicator.

### 2.2 Rapid Numeric Keypad & Swipe Action Flow
Directly matching Image 1 (Right Screen):
- High-contrast, large-format amount input (e.g., `\$19,29.00`).
- Dedicated custom numeric keypad (digits 1–9, 0, decimal, backspace) designed for rapid 1-handed thumb entry.
- **Interactive Action Pill / Slider:** `[ → Swipe to Post / Record ]` featuring haptic feedback upon completion, preventing accidental double-taps while providing a satisfying sensory reward.

### 2.3 Financial Analytics & Segmented Progress Indicators
Directly matching Image 2 (`media_1795186404389_4a2b57b1.jpg`):
- **OLED Dark Mode Dashboard:** Deep black background (`#0B0E14`) with elevated slate cards (`#151B26`).
- **Category Donut / Pie Chart:** Clean radial breakdown with thin angular indicator lines pointing directly to category values (Meals, Rent, Utilities).
- **Segmented Invoice Status Bars:** Visual progress bars displaying:
  - Overdue vs Not Due Yet (e.g., red solid bar for overdue, diagonal striped pattern for not due yet).
  - Deposited vs In Clearing.
- **Bank Reconciliation Card:** Frosted card displaying Bank Name, Bank Balance vs Ledger Balance, and an interactive pill badge: `"120 To Review"` that routes to the 1-tap reconciliation queue.

---

## 3. Offline-First State & Synchronization Engine

```mermaid
sequenceDiagram
    participant User
    participant FlutterUI
    participant Riverpod
    participant DriftLocalDB
    participant SyncEngine
    participant BackendAPI

    User->>FlutterUI: Enters Transaction & Swipes "Post"
    FlutterUI->>Riverpod: Dispatch CreateTransactionCommand(UUID)
    Riverpod->>DriftLocalDB: Write Transaction (Status: PENDING_SYNC)
    Riverpod->>FlutterUI: Optimistic UI Update (Immediate Success Toast)
    
    par Background Sync
        SyncEngine->>DriftLocalDB: Query unsynced mutations (PENDING_SYNC)
        SyncEngine->>BackendAPI: POST /api/transactions (Idempotency-Key: UUID)
        alt Network Success (200 OK)
            BackendAPI-->>SyncEngine: Returns Posted Journal Response
            SyncEngine->>DriftLocalDB: Mark Status = SYNCED
            SyncEngine->>Riverpod: Notify Sync State Updated
        else Network Offline / Failure
            SyncEngine->>SyncEngine: Schedule Exponential Backoff Retry (5s, 15s, 45s...)
            SyncEngine->>FlutterUI: Show Subtle Offline Indicator Pill
        end
    end
```

### 3.1 Local Persistence with Drift (SQLite)
- Local schema mirrors domain entities with client-generated UUIDv4 keys.
- Write operations are committed to Drift synchronously within milliseconds. The user is never blocked by network latency.

### 3.2 Sync Engine Invariants
1. **Idempotency Guarantees:** Every mutation contains a client-generated UUID used as the `Idempotency-Key`. The backend treats repeated requests with the same key as idempotent operations.
2. **Server-Authoritative Settlement:** In the rare event of a conflict (e.g., concurrent edits across two devices), server journal entries dictate authoritative ledger numbers, updating the local database during background pull cycles.
3. **Status Indicators:** Every transaction item displays a subtle state dot:
   - Green / None: Synced with cloud ledger.
   - Amber Clock: Queued locally in pending offline queue.
   - Red Warning: Sync failed requiring user review.

---

## 4. Key Dependencies in `mobile/pubspec.yaml`

```yaml
dependencies:
  flutter:
    sdk: flutter
  flutter_localizations:
    sdk: flutter
  
  # State Management & Routing
  flutter_riverpod: ^2.6.1
  go_router: ^14.8.1
  
  # Local Storage & Database (Offline-First)
  drift: ^2.24.2
  sqlite3_flutter_libs: ^0.5.28
  path_provider: ^2.1.5
  flutter_secure_storage: ^9.2.4
  
  # Networking & HTTP
  dio: ^5.8.0+1
  uuid: ^4.5.1
  connectivity_plus: ^6.1.3
  
  # UI & Design System
  google_fonts: ^6.2.1
  lucide_icons: ^0.257.0
  fl_chart: ^0.70.2
  intl: ^0.20.2
  shimmer: ^3.0.0
  
  # Printing & Sharing
  pdf: ^3.11.2
  printing: ^5.14.0
  share_plus: ^10.1.4
```
