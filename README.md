# Kada Ledger (Web App)

A modern, full-stack digital credit ledger (Khata) and business management web application built for vendors and merchants. Features real-time sync with Cloud Firestore, payment integrations with Razorpay, a comprehensive vendor dashboard, and a super admin control panel.

---

## 🚀 Tech Stack

- **Framework:** [Next.js 16](https://nextjs.org/) (App Router)
- **Language:** TypeScript 5.9
- **Database:** Google Cloud Firestore (via `firebase-admin` & client SDK)
- **Styling:** Tailwind CSS v4 & Lucide Icons
- **Auth:** JWT-based vendor and admin authentication with `bcryptjs`
- **Payments:** Razorpay Orders & Webhook/Verification API
- **Testing:** Jest & `ts-jest`
- **Linting:** ESLint 9

---

## 📁 Project Structure

```
├── app/
│   ├── (marketing)/         # Marketing landing pages, blog, pricing, testimonials
│   ├── admin/               # Super Admin portal (overview, vendors, plans, settings)
│   ├── dashboard/           # Vendor dashboard (customers, transactions, reports, analytics)
│   ├── api/                 # Next.js Route Handlers (auth, customers, transactions, admin, payments)
│   └── login / register / onboarding
├── components/              # Reusable UI components & modals
├── lib/                     # Utilities, auth, Firestore, and sync services
├── scripts/                 # Bootstrap, migration, and data management scripts
└── tests/                   # Jest unit and API integration tests
```

---

## 🛠️ Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` or `.env.local` and configure your credentials:

```bash
cp .env.example .env.local
```

Required variables:
- `JWT_SECRET`: Secret key for JWT token signing.
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`: Service account credentials for Firebase Admin.
- `NEXT_PUBLIC_FIREBASE_*`: Firebase Client configuration for real-time listener features.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`: Razorpay API credentials for payments.
- `CRON_SECRET`: Authorization bearer token for scheduled cron endpoints.

### 3. Bootstrap Firestore Collections & Default Plans

Initialize plans and ensure database indexes/documents are set up:

```bash
npm run firestore:bootstrap
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts the Next.js development server with Webpack |
| `npm run build` | Compiles and builds production-ready static & dynamic routes |
| `npm run start` | Runs the production build server |
| `npm run lint` | Runs ESLint 9 against TypeScript & JSX code |
| `npm test` | Runs Jest unit and API test suites |
| `npm run firestore:bootstrap` | Initializes default subscription plans and validates schema in Firestore |

---

## 🔐 Admin Access

Super Admin routes are available under `/admin`.
- Sign in at `/admin/login`. The admin password comes from `ADMIN_PASSWORD`. The local Firestore emulator accepts the development fallback `admin123` when no password is configured.
- Admin navigation includes Overview, Subscription Plans, Vendor Management, Transaction Audit, and Platform Settings.
- To read Cloud Firestore locally with existing Google Application Default Credentials, set `FIREBASE_USE_APPLICATION_DEFAULT=true` and `FIREBASE_PROJECT_ID` to the intended project. Set a separate local `JWT_SECRET` and `ADMIN_PASSWORD`, then start the server with `npm run dev -- --hostname 127.0.0.1`.
