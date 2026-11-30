# DEPLOYMENT & DEVOPS INFRASTRUCTURE SPECIFICATION

**Author:** Senior DevOps & Cloud Infrastructure Engineer  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Cloud Infrastructure & Hosting Topology

Kada Ledger uses a resilient, containerized multi-tier cloud topology designed for 99.95% uptime and sub-100ms global API latency:

```
+-----------------------------------------------------------------------------------------+
|                                    EDGE TIER (Cloudflare)                               |
|   - Global CDN & Static Asset Caching                                                  |
|   - DDoS Mitigation & Web Application Firewall (WAF)                                   |
|   - SSL / TLS 1.3 Termination & Geolocation Routing                                    |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
|                                 APPLICATION COMPUTE CLUSTER                             |
|   - Kubernetes (EKS / GKE) or High-Availability Container Instances                    |
|   - Dockerized Next.js 16 Web & API Service                                            |
|   - Autoscaling based on CPU / Memory / Request Rate                                    |
|   - Worker Pool: Background job processors for reports, PDF generation, reminders      |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
|                                   DATA & STORAGE TIER                                   |
|   - Primary Database: Multi-AZ High-Availability Managed Database with Read Replicas   |
|   - Google Cloud Firestore (Realtime Synchronized Multi-Region Store)                  |
|   - Redis Cluster (In-Memory Caching, Rate Limiting & Queue Management)                |
|   - Object Storage: Encrypted S3 / Cloud Storage (Invoices, Receipts, Backups)         |
+-----------------------------------------------------------------------------------------+
```

---

## 2. Docker Containerization (`Dockerfile`)

```dockerfile
# Multi-stage production Dockerfile
FROM node:20-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

# Stage 1: Install dependencies
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Stage 2: Build application
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
RUN npm run build

# Stage 3: Production runner
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
```

---

## 3. Continuous Integration & Deployment (CI/CD)

The GitHub Actions pipeline automates quality checks on every push and pull request:
1. **Lint & Typecheck:** Runs `eslint` and `tsc --noEmit`.
2. **Automated Unit & Financial Tests:** Executes `npm test` verifying double-entry arithmetic, journal balancing, and API contracts.
3. **Flutter Test Suite:** Runs `flutter analyze` and `flutter test` for mobile code.
4. **Security Scan:** Snyk & Trivy vulnerability scan on npm dependencies and Docker container base images.
5. **Canary Deployment:** Automates rolling deployment to staging, followed by automated smoke tests before zero-downtime production cutover.

---

## 4. Monitoring, Observability & Disaster Recovery

- **APM & Tracing:** OpenTelemetry distributed tracing integrated with Datadog / Grafana Tempo.
- **Error Tracking:** Sentry SDK initialized in both Next.js web and Flutter mobile applications for real-time crash reporting with stack-trace deobfuscation.
- **Automated Backup Strategy:**
  - Automated point-in-time recovery (PITR) for primary database (retained for 35 days).
  - Daily encrypted snapshot exports to geographically isolated cold storage (GCS / AWS S3 Glacier).
  - Monthly automated disaster recovery drill validating database restore in under 15 minutes.

---

## Verified operational requirements (added 2026-11-22)

These are required by code that exists in this repository today.

| Item | Why | How |
|---|---|---|
| `JWT_SECRET` ≥ 32 random chars | Production refuses to sign/verify without it | Vercel env |
| `CRON_SECRET` ≥ 16 chars | Cron routes fail closed without it | Vercel env |
| `RATE_LIMIT_SALT` (optional) | Salt for hashed rate-limit identities; defaults to `JWT_SECRET` | Vercel env |
| Firestore TTL policy on `rate_limits.expireAt` | Deletes old counters | `gcloud firestore fields ttls update expireAt --collection-group=rate_limits --enable-ttl` |
| Firestore index: collection group `ledger_outbox` (`status` ASC, `nextAttemptAt` ASC) | Ledger relay query | Console or `firestore.indexes.json` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Checkout; verify refuses without the secret | Vercel env |
| `LEDGER_DATABASE_URL`, `LEDGER_OUTBOX_ENABLED` | Ledger (doc 22) | Leave unset until Postgres exists |

Tests: `npm test` (unit + Postgres via PGlite) and `npm run test:emulator` (Firestore emulator; needs Java 21).

