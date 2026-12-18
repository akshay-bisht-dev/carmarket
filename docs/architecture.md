# Architecture

## Overview

```mermaid
flowchart LR
  B[Browser / PWA] -->|HTTPS| W[Next.js web<br/>SSR pages + /api/v1 proxy]
  W -->|/api/v1, /media| A[Express API<br/>modular monolith]
  A --> P[(PostgreSQL<br/>marketplace + cms schemas)]
  A --> R[(Redis<br/>cache, rate limits, queues)]
  A --> S[(Object storage<br/>public + private)]
  A -.optional.-> O[(OpenSearch)]
  R --> K[Worker<br/>BullMQ jobs + scheduler]
  K --> P
  A & K --> X[External: Razorpay, MSG91,<br/>WhatsApp Cloud, SMTP, Web Push, Google]
```

- **One web app, three products.** The customer marketplace, the dealer portal (`/dealer`) and the admin panel (`/admin`) share one Next.js app, one design system and one sign-in. Marketplace pages are server-rendered for SEO; the portal and admin pages are client-rendered behind authentication.
- **Same-origin API.** The browser only talks to the web origin. Next.js rewrites `/api/v1/*`, `/media/*` and `/api/docs/*` to the API, so auth cookies stay first-party (`SameSite=Lax`, `HttpOnly`) and no CORS is needed in production. Server components call the API directly over the private network and forward the access token.
- **Modular monolith.** Each business area is a module in `apps/api/src/modules` that registers its own routes, validation and permissions with a shared `moduleRouter`. Modules talk to each other through service functions (for example `leadService.assignLead`), not HTTP. Any module can later be extracted behind the same interface.

## API modules

| Module | Responsibility |
|---|---|
| `auth` | Email/password, mobile OTP, Google, sessions, MFA, password reset, profile |
| `catalog` | Brands, models, generations, variants, specs, cities, PIN codes; admin catalogue |
| `listings` / `listingService` | Listing lifecycle, photos, documents, approvals, favourites, saved searches, price history |
| `search` | Filters, facets, full-text search, radius search, natural-language parsing, recommendations; Postgres or OpenSearch provider |
| `leads` / `leadService` | Lead capture, eligibility, assignment, SLA expiry, reassignment, CRM activities, disputes |
| `dealers` | Dealer onboarding, profile, branches, staff, offers, reviews replies, dashboard |
| `inventory` | Dealer inventory CRUD, availability, featured listings, CSV/XLSX import jobs |
| `billing` / `wallet` | Plans, subscriptions, checkout, webhooks, invoices with GST, wallet and credit ledger |
| `pricing` | City prices, road-tax rules, on-road calculator, EMI, valuation, loan eligibility |
| `services` | Reviews, reports, support tickets, inspections, finance and insurance partners |
| `notifications` | In-app inbox, web push subscriptions; delivery over email, SMS, WhatsApp, push |
| `growth` | Referrals, analytics events |
| `privacy` | Consents, data export, deletion and correction requests, signed private file links |
| `cms` | Pages, articles, banners (EN/HI) |
| `admin` | Overview, verification, approvals, lead overrides, payments, moderation, partners, campaigns, reports, settings, audit |

Cross-cutting code lives in `apps/api/src/lib`: `route.ts` (routing, Zod validation, auth, permissions, rate limits, OpenAPI registry), `auth.ts`, `crypto.ts`, `audit.ts`, `settings.ts`, `queue.ts`, `storage.ts`, `messaging.ts`, `dealerAccess.ts`.

## Request lifecycle

1. `moduleRouter` validates params, query and body with Zod and rejects unknown shapes with `400 VALIDATION_ERROR`.
2. Authentication reads the `cm_at` cookie or a Bearer token (15-minute JWT). Privileged roles must have a session that passed TOTP (`MFA_REQUIRED` / `MFA_SETUP_REQUIRED` otherwise).
3. Authorisation checks staff permissions (`listings.approve`, `payments.refund`, …) or, for dealer routes, the caller's membership and member permissions in the dealership named by the `x-dealer-id` header.
4. The handler runs; state changes that matter are written in one transaction together with their ledger entries and audit records.
5. Errors map to a stable JSON shape `{ error: { code, message, details? } }`.

## Key flows

**Lead assignment (rules 4 and 5).** A new lead goes to the listing's dealer; a model-level lead (best offer, test drive) goes through eligibility: verified dealer, active subscription, enough credits, sells the brand or has the model in stock, branch within `leads.radiusKm`. Candidates are ranked by performance score or round robin. Assignment, credit debit and lead update happen in one transaction; a partial unique index guarantees a single active assignment even under concurrency. A scheduler job expires assignments past `respondBy`, refunds the credit and reassigns, up to `leads.maxAssignmentAttempts`.

**Used-car listing (rule 1).** Draft → photos → RC upload to private storage → submit → `PENDING_APPROVAL` → admin approves (publishes, sets expiry) or rejects with a reason. Significant edits to a live used listing send it back to review. Every transition is written to `listing_status_history`; every price change to the append-only `listing_price_history`.

**Payments (rule 10).** Checkout creates a provider order and a `payments` row. Confirmation (client signature or webhook, both verified and idempotent) captures the payment, activates the subscription or grants credits, posts ledger entries and issues a GST invoice with a gap-free number. Refunds post reversing ledger entries; ledger rows can never be updated or deleted.

## Background work

`QUEUE_MODE=inline` runs jobs in-process (development and tests). `QUEUE_MODE=bullmq` sends them to Redis for `worker.ts`. Jobs: search indexing, saved-search matching, notifications fan-out, inventory imports. The scheduler (single-run guarded by a Redis lock) handles lead SLA expiry (every minute), listing expiry (10 minutes) and subscription renewals (hourly).

## Data

PostgreSQL with two schemas: `marketplace` (owned by the API, 60+ tables) and `cms`. See the generated [ERD](database/erd.md) and [data dictionary](database/data-dictionary.md). Integrity rules that Prisma cannot express are in a hand-written migration: the single-active-assignment index, append-only triggers on the ledger, audit log and price history, non-negative wallet checks and listing seller consistency.

## Frontend

- `lib/api.ts` (client fetch with silent token refresh), `lib/server.ts` (server fetch), `lib/hooks.ts`.
- `lib/i18n.ts` holds English and Hindi strings; the locale comes from the user profile, a cookie or `Accept-Language`.
- `public/sw.js` precaches the shell, serves cached pages and media offline, keeps favourites available offline and handles push notifications.
- Admin charts (`components/admin/charts.tsx`) are hand-built SVG with hover tooltips and a table view.
