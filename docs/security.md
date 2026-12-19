# Security and privacy

## Controls in the application

| Area | Control | Where |
|---|---|---|
| Passwords | bcrypt (cost 12); 8–128 characters with a letter and a number; sign-in always runs a hash comparison to blunt user enumeration by timing | `modules/auth.ts` |
| OTP | 6-digit codes, short expiry, at most 5 wrong attempts per challenge, rate-limited requests; codes are only echoed to the client when `OTP_DEV_ECHO=true` outside production | `modules/auth.ts` |
| Sessions | 15-minute JWT access token and a 30-day refresh token stored hashed per session; every refresh rotates the token, and reuse of an old one revokes all of the user's sessions; users can list and revoke sessions | `lib/auth.ts` |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Secure` in production; the refresh cookie is scoped to `/api/v1/auth`; the browser only talks to the web origin | `lib/auth.ts`, `next.config.ts` |
| MFA | TOTP for every role marked privileged; privileged APIs return `MFA_SETUP_REQUIRED` or `MFA_REQUIRED` until the session passes TOTP; production refuses to start without `MFA_ENFORCED=true` | `lib/route.ts`, `config/env.ts` |
| Authorisation | Staff: 28 permissions grouped into roles (system and custom). Dealers: membership per dealership with per-member permissions (`inventory.write`, `leads.write`, `billing.manage`, …). Every route declares its permission, and tests check separation between roles | `lib/route.ts`, `lib/dealerAccess.ts` |
| Input validation | Every route validates params, query and body with Zod; unknown shapes are rejected | `lib/route.ts` |
| Uploads | Size and count limits per route, MIME allow-lists (images for photos; PDF or images for documents), random storage keys, path-traversal guard | `lib/route.ts`, `lib/storage.ts` |
| Private documents | RC, insurance and KYC documents go to a private bucket/folder and are served only through signed links valid for 5 minutes, after a permission check | `lib/storage.ts`, `modules/privacy.ts` |
| Encryption at rest | Vehicle registration numbers, VINs and MFA secrets are encrypted with AES-256-GCM (`DATA_ENCRYPTION_KEY`) before they reach the database; storage-level encryption (RDS, S3 SSE-KMS) on top | `lib/crypto.ts` |
| Encryption in transit | HTTPS at the edge (CloudFront/ALB with ACM), TLS to RDS and ElastiCache, HSTS | Infrastructure |
| Contact privacy | Seller and customer phone numbers are revealed only to signed-in users with a verified mobile, and each reveal is recorded as a lead; dealers see lead contact details only after accepting | `modules/listings.ts`, `modules/leads.ts` |
| Rate limiting | Redis fixed-window limits on 19 sensitive routes (sign-in, OTP, password reset, leads, contact reveal, reports, uploads, …); add AWS WAF rate rules at the edge | `lib/rateLimit.ts` |
| HTTP headers | Helmet on the API (strict CSP for JSON responses, `nosniff`, no referrer); `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy` on the web app | `app.ts`, `next.config.ts` |
| Audit | Verification, approvals, overrides, refunds, wallet adjustments, role changes, settings, catalogue and pricing changes are written to `audit_logs` with actor, before/after and IP; a database trigger makes the table append-only | `lib/audit.ts`, migration `integrity_rules` |
| Financial integrity | Ledger entries are append-only (trigger), wallets cannot go negative (check constraint), refunds cannot exceed the payment (check constraint), webhook and client confirmations are signature-checked and idempotent | `modules/billing.ts`, `modules/wallet.ts` |
| Secrets | Validated at start-up; production refuses development values for JWT, encryption and webhook secrets | `config/env.ts` |

## Fraud monitoring

Automated risk scoring runs when a listing is submitted, when a live listing's price, registration number or VIN changes, and when a customer sends an enquiry (`modules/fraud.ts`). Each suspicious signal becomes a **risk flag** with points:

| Signal | Points | Raised when |
|---|---|---|
| Duplicate registration / VIN | 60 (another seller) · 20 (same seller relisting) | The same registration number or VIN is on another live or pending listing |
| Price anomaly | 50 (under half the threshold) · 35 | A used car is priced below `fraud.priceAnomalyRatio` (default 60%) of its estimated value, from the same depreciation model and live comparables as the valuation tool |
| New account | 15 | An individual seller's account is younger than `fraud.newAccountHours` (48) |
| Listing velocity | 25 | An individual seller creates more than `fraud.maxListingsPerDay` (3) listings in 24 hours |
| Enquiry burst | 30 (on the account) | A customer sends more than `fraud.maxEnquiriesPerHour` (10) enquiries in an hour; enquiries are never blocked |

Open flags add up to the listing's risk score (capped at 100). At or above `fraud.holdScore` (60) a listing is **never auto-approved**, even under the `AUTO` inventory policy; the status history records why. Staff work the queue at `/admin/risk` and on each listing's review page: **Clear** (false alarm; the signal is not raised again for that listing) or **Confirm** (recorded finding; staff then reject the listing or suspend the account with the existing actions). Every decision needs a note and is audited. Thresholds are settings in `/admin/settings`.

Duplicate detection uses **blind indexes**: a keyed HMAC-SHA256 of the normalised registration number and VIN (key derived from `DATA_ENCRYPTION_KEY`), stored next to the encrypted value. Matching is an indexed lookup, so no listing needs decrypting, and the hash cannot be reversed without the key. The hash columns are omitted from every query by default (Prisma global `omit`) and never appear in API responses.

Also in place: OTP attempt limits, refresh-token reuse detection, the user reports queue, dealer performance scoring that demotes unresponsive dealers, lead disputes with admin review, and the audit trail of privileged actions.

Not yet in place: device fingerprinting, and signals that need outside data (stolen-vehicle registries, the Vahan RC check). They fit as further signals in the same module.

## Privacy (DPDP Act 2023)

| Right / duty | Implementation |
|---|---|
| Notice and consent | Terms, privacy and marketing consents recorded at sign-up with version, time and IP; consents can be granted or withdrawn at any time; history is append-only |
| Purpose limitation | Finance and insurance enquiries are shared with a partner only after explicit consent on that enquiry |
| Access / portability | `/account/privacy` → download my data (JSON) |
| Correction and erasure | Requests reviewed in `/admin/privacy`; erasure anonymises the user (name, email, phone, Google link, sessions, favourites, saved searches) while keeping invoices and ledger rows that tax law requires |
| Data residency | Deploy in ap-south-1 (Mumbai) |
| Breach response | Audit log + request IDs in logs support investigation; notify the Data Protection Board and affected users as required |

## Before go-live checklist

1. External penetration test (OWASP ASVS level 2) covering authentication, dealer scoping (`x-dealer-id` tampering), file uploads, payment flows and admin APIs. **Not yet performed.**
2. Dependency audit in CI (`npm audit --omit=dev`). After upgrading to Next 16 and Prisma 7, and overriding `exceljs`'s `unzipper` (Zip Slip) and `uuid` to patched versions (XLSX import is covered by a test), what remains handles no attacker-controlled input at runtime:
   - `prisma` CLI → `@prisma/config` → `effect` 3.20.0 (high, a slow regular expression in its schema validator). Prisma 7.10.1 pins this exact version, and npm cannot override an exact pin cleanly. It only parses our own `prisma.config.ts` when the CLI runs (`generate`, `migrate deploy`). Clears when Prisma ships a patched pin.
   - `exceljs` → `archiver` → `glob` (moderate): used when writing workbooks, with fixed patterns.
   Re-run the audit on every Prisma release.
3. Rotate all secrets created for staging; confirm `MFA_ENFORCED=true` and `COOKIE_SECURE=true`.
4. Enable AWS WAF managed rule groups and rate-based rules; GuardDuty; CloudTrail.
5. Confirm S3 private bucket blocks public access and only the API task role can read it.
6. Run the backup restore drill (deployment.md).
7. Enrol every staff account in MFA before granting roles.
