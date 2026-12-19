# Requirements and scope traceability

Source: *Car Marketplace – Final Project Scope Document v1.0*. This document maps every scoped requirement to where it is implemented and how it is verified, and lists the deliberate deviations and remaining work honestly.

Status key: **Done** = implemented and exercised by tests or browser checks · **Done (driver)** = implemented behind a provider interface; runs with a console/mock driver locally and needs production credentials to be checked against the real service · **Partial** = the core is in place, with the gap stated · **Process** = an activity, not code.

## 1. Phase 1 – must-have

### A. Customer marketplace

| Requirement | Status | Where |
|---|---|---|
| Homepage and discovery | Done | `web/app/page.tsx` (banners, popular models, recommended, cities) |
| New and used listings | Done | `/cars`, `/new-cars`; API `listings`, `search` modules |
| Brands, models, generations, variants | Done | Catalogue tables; `/brands/[brand]`, `/models/[brand]/[model]` |
| Advanced search and filters | Done | `/cars` filters and facets; `search.ts` (Postgres provider with full-text `tsvector`) |
| City and PIN-code search | Done | `pincode` + `radiusKm` query; distance-sorted results (test: *finds cars near a PIN code*) |
| Detail pages, specs, photos | Done | `/cars/[slug]` with gallery, spec sheet, price history, inspection report, JSON-LD |
| Comparison (default 4) | Done | `/compare`; limit is the `compare.maxVehicles` setting (test: *limits comparison*) |
| Favourites and saved searches | Done | `/account/favourites`, `/account/searches` |
| Dealer profiles and branches | Done | `/dealers/[slug]` with branches, hours, map links, reviews |
| Customer enquiries | Done | Enquiry, best offer, test drive and callback leads from the detail page |
| Phone and WhatsApp contact | Done | Reveal-to-contact for verified users, recorded as a lead |
| Responsive interface | Done | Tailwind layouts checked at mobile and desktop widths |

### B. Customer authentication

| Requirement | Status | Where |
|---|---|---|
| Google sign-in | Done (driver) | `POST /auth/google` verifies Google ID tokens; needs `GOOGLE_CLIENT_ID` |
| Mobile OTP | Done (driver) | `POST /auth/otp/*`; MSG91 driver, console driver locally; attempts are counted and limited |
| Email/password | Done | bcrypt hashes, password reset by email link |
| Mobile verification before enquiries (rule 8) | Done | Enforced in the leads module (test: *requires a verified mobile before sending an enquiry*) |
| Customer dashboard, enquiry history, saved vehicles | Done | `/account/*` |

### C. Used-vehicle selling

| Requirement | Status | Where |
|---|---|---|
| Seller registration and listing creation | Done | `/sell` → four-step editor (details, photos, documents, submit) |
| Ownership document submission | Done | RC/insurance uploads to private storage, served through signed expiring links |
| Seller verification and admin approval (rule 1) | Done | Listing stays `PENDING_APPROVAL` until approved in `/admin/listings` (test: *requires photos, an RC document and admin approval*) |
| Listing status management | Done | Status history table; mark sold, deactivate, renew; significant edits go back to review |

### D. Dealer portal

| Requirement | Status | Where |
|---|---|---|
| Registration, onboarding, admin verification (rule 2) | Done | `/dealer/onboarding`; unverified dealers cannot publish or receive leads (test: *cannot publish until verified*) |
| Profile, branches, staff accounts | Done | `/dealer/profile`, `/dealer/branches`, `/dealer/staff` with per-member permissions |
| One user, many dealerships (rule 3) | Done | Dealership switcher; access scoped by membership (test: *lets one user manage multiple dealerships*) |
| New and used inventory, availability | Done | `/dealer/inventory` (in stock, reserved, sold, on order) |
| CSV/Excel bulk import | Done | `/dealer/inventory/import`: template, upload (CSV or XLSX), per-row errors, upsert by `stock_ref` |
| Dashboard | Done | `/dealer` KPIs, leads due, plan usage |
| Subscription management | Done | `/dealer/billing` |

### E. Admin panel

| Requirement | Status | Where |
|---|---|---|
| Customer, dealer and seller management | Done | `/admin/users`, `/admin/dealers` (verify, reject, suspend, reinstate, documents) |
| Catalogue management | Done | `/admin/catalog` (brands → models → generations → variants, cities, PIN codes) |
| Listing approvals and inventory approvals (rule 9) | Done | `/admin/listings`; dealer inventory policy `AUTO` / `MANUAL` / `TRUSTED_AUTO` in `/admin/settings` |
| Lead management | Done | `/admin/leads` (override, auto-assign, performance) |
| Roles and permissions | Done | `/admin/roles` (custom roles from 28 permissions), role assignment per user |
| Reports and audit logs | Done | `/admin/reports` (charts, funnel, CSV export), `/admin/audit` |
| Marketplace configuration | Done | `/admin/settings` (16 typed settings, audited) |

## 2. Phase 2 – should-have

| Area | Requirement | Status | Notes |
|---|---|---|---|
| Leads | Automatic assignment (rule 4) | Done | Eligible dealers by brand, city radius, verification, plan, credits; `SCORE` or `ROUND_ROBIN` strategy |
| | Admin override | Done | Previous dealer's credit refunded (test: *lets admins override the assignment*) |
| | One active assignment (rule 5) | Done | Partial unique index `uq_lead_active_assignment` (test runs concurrent assignments) |
| | Acceptance, contact tracking, deadlines, reassignment | Done | Contact details hidden until accepted; SLA job expires and reassigns (test: *expires unanswered leads*) |
| | Dealer performance | Done | Score from acceptance rate, response time and wins; drives routing |
| | Credits, purchases, disputes, refunds | Done | Credit packs, disputes resolved in `/admin/disputes` with refunds |
| Dealer business | CRM and follow-ups | Done | Lead pipeline statuses, activities with due dates |
| | Staff permissions, branch management | Done | |
| | Ratings and reviews | Done | Dealer reviews with moderation and dealer replies |
| | Featured listings, advertising campaigns | Done | Featured slots charged to the wallet; campaigns with placements, impressions and clicks |
| Billing | Free and paid plans; monthly, quarterly, yearly | Done | `/admin/plans` |
| | Payment gateway | Done (driver) | Razorpay orders, signature checks and webhooks; `mock` provider locally |
| | Wallet, credits, history, refunds | Done | Immutable ledger (rule 10) |
| | GST invoices | Done | CGST+SGST within the state, IGST across states, sequential numbering (tests) |
| Pricing | City-wise reference prices; verified vs estimate (rule 6) | Done | Every price carries `VERIFIED` or `ESTIMATE`, shown in the UI |
| | Dealer offers, on-road calculator, valuation, price history | Done | `/tools/*`, `/dealer/offers` |
| Customer services | Test drives, inspections and digital reports | Done | `/admin/inspections` writes the checklist report shown on the listing |
| | Reviews (rule 7), reporting and moderation, support tickets | Done | One review per customer per model is a unique constraint (test) |
| Finance & insurance | EMI, loan eligibility, partner enquiries, offer comparison | Done | Indicative only; enquiries are shared with partners only after consent |

## 3. Phase 3 – growth

| Requirement | Status | Notes |
|---|---|---|
| English and Hindi | Done | UI dictionaries, language toggle stored per user, Hindi city names, per-locale CMS content |
| SEO, structured data, landing pages | Done | Server-rendered pages, `sitemap.xml`, `robots.txt`, JSON-LD (Car, Product, AutoDealer), `/used-cars/[city]` and `/used-cars/[city]/[model]` |
| Saved-search notifications | Done | New listings are matched against saved searches by a background job |
| Email, SMS, WhatsApp | Done (driver) | SMTP, MSG91 and WhatsApp Cloud API drivers; console locally |
| Web push, installable PWA, offline saved vehicles | Done | VAPID push, service worker, offline page, favourites cached for offline use |
| AI-assisted search and recommendations | Partial | Natural-language queries in English and Hindi are parsed with rules ("diesel SUV under 10 lakh in Pune"), and recommendations come from browsing signals. No language-model service is connected |
| Analytics and BI | Partial | First-party event capture and admin reports with CSV export. No data warehouse or BI tool connected |
| Referral programme | Done | Referral codes, credits on qualifying actions |
| Marketing automation | Partial | Consent capture (append-only history), saved-search alerts and the notification pipeline are in place. There is no campaign or journey builder |
| Location-based discovery | Done | PIN code or browser location with radius search |

## 4. Security and privacy

See [security.md](security.md) for detail.

| Requirement | Status |
|---|---|
| RBAC | Done (staff permissions plus dealer membership permissions) |
| MFA for privileged users | Done (TOTP; production refuses to start with `MFA_ENFORCED=false`) |
| Sessions | Done (15-minute access token, rotating refresh token with reuse detection) |
| Encryption in transit and at rest | Done in the application (AES-256-GCM fields); TLS and storage encryption are configured in the infrastructure |
| Secure document storage | Done (private bucket or folder, signed expiring links) |
| Rate limiting | Done (Redis fixed window per route) |
| Fraud monitoring | Done (risk scoring on listings and enquiries: duplicates by blind index, price anomalies, new accounts, velocity; risky listings held from auto-approval; `/admin/risk` review queue) |
| Audit logging | Done (append-only by trigger) |
| Consent and privacy requests | Done (DPDP-style export, correction, erasure by anonymisation) |
| Backup and disaster recovery | Process (runbook in [deployment.md](deployment.md#backup-and-disaster-recovery)) |
| Security and penetration testing | Process (not yet performed; checklist in security.md) |

## 5. Deviations from the technology plan

| Planned | Delivered | Why |
|---|---|---|
| Payload CMS | Built-in `cms` schema and admin screens (pages, articles, banners, EN/HI) | Payload needs its own Next.js app and admin; the content needs here are small, and one admin and auth model is simpler to secure and operate. The `cms` schema stays separate, so Payload can be adopted later |
| PostGIS | Bounding box plus haversine distance in SQL | Same results at this data volume without an extension. The compose stack uses the PostGIS image, so moving to `ST_DWithin` later needs no infrastructure change |
| OpenSearch | Implemented as an optional provider; PostgreSQL full-text search is the default | The OpenSearch provider has not been run against a live cluster yet |

## 6. Out of scope (unchanged)

Spare parts, rentals, auctions, B2B wholesale, dealer-to-dealer exchange, fleet management, OEM and lender portals, franchise management, logistics, loyalty ecosystem and native mobile apps.
