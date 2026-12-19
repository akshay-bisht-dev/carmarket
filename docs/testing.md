# Testing

## Automated: API integration tests

`apps/api/test`, run with Vitest against a real PostgreSQL and Redis (no mocks of the database). `globalSetup.ts` points at a separate `carmarket_test` database (override with `TEST_DATABASE_URL`), applies the migrations (Prisma creates the database if needed) and reseeds it, so tests exercise the real constraints, triggers and transactions.

```bash
npm test
```

Current result: **7 files, 54 tests, all passing** (about 45 seconds). CI (`.github/workflows/ci.yml`) runs type checks, these tests, both builds and a dependency audit, then the end-to-end suite against production builds and a Docker Compose smoke test, on every push and pull request.

| File | What it proves |
|---|---|
| `auth.test.ts` | Email, OTP and refresh flows; weak-password and bad-OTP handling; refresh-token rotation with reuse detection; logout; **rule 8** (verified mobile before enquiries); MFA gate for privileged staff; permission separation between admin roles |
| `listings.test.ts` | **Rule 1** (photos + RC + admin approval before publication); significant edits return to review; price history; rejection with reason; contact reveal only for verified users; filters, facets, paging; PIN-code radius search; English and Hindi natural-language queries; suspended dealers hidden; compare limit; favourites and saved searches |
| `dealers.test.ts` | **Rule 2** (unverified dealers cannot publish); **rule 3** (one user, several dealerships, scoped access); **rule 9** (approval policies); sales-staff permission limits; CSV import with row errors and upserts; XLSX import; branches, staff, availability |
| `leads.test.ts` | **Rule 4** (automatic assignment to an eligible nearby dealer, credit charged); **rule 5** under concurrent assignment; contact details hidden until accepted; CRM pipeline; SLA expiry with refund and reassignment; admin override with refund; dispute refunds |
| `billing.test.ts` | Plan purchase end to end; CGST/SGST vs IGST; sequential invoice numbers; signature checks and idempotent capture; webhook signatures; refunds with **rule 10** history; featured listings charged to the wallet |
| `fraud.test.ts` | Normalised blind-index hashes that never appear in responses; a copied registration on a brand-new account scores 75 and tops the risk-sorted queue; price anomalies against the valuation model; risky dealer stock held despite the `AUTO` policy; clearing and confirming flags (cleared signals stay cleared on resubmission, decisions audited); enquiry bursts flagged without blocking; staff-only access |
| `platform.test.ts` | Append-only ledger and audit log; non-negative wallets; **rule 7** (one review per model); **rule 6** (verified vs estimate in the on-road price); EMI and valuation; privacy export and erasure; configurable compare limit with audit; reports and CSV; OpenAPI covers every route |

Business rule 9 (configurable inventory approval) is covered in `dealers.test.ts`, which publishes under the `TRUSTED_AUTO` policy (new dealer goes to review) and then the `AUTO` policy (published immediately).

## Automated: type checks and builds

```bash
npm run typecheck
```

```bash
npm run build
```

Both apps type-check under `strict`, and `next build` compiles every route of the web app (marketplace, account, dealer portal, admin).

## Automated: end-to-end tests (Playwright)

`apps/web/e2e`, run against a running stack (web on `E2E_BASE_URL`, default `http://localhost:3000`, with the API behind it):

```bash
npm run e2e -w @carmarket/web
```

The global setup reseeds the database the API uses (`seed.ts --reset`, which also clears cached catalogue data and rate-limit counters), then signs each demo user in once and reuses the session cookies. Point it at a development or CI database only; it refuses to run with `NODE_ENV=production`. Set `E2E_SKIP_SEED=1` to keep the current data.

Current result: **21 tests, all passing** (about 30 seconds against production builds), stable across repeated runs. Start the web server with `SSR_REVALIDATE_SECONDS=0` for test runs, so it does not serve pages cached from before the reseed.

| Spec | What it proves |
|---|---|
| `marketplace.spec.ts` | Plain-language search from the home page; listing detail with price, contact and `Car` structured data; comparing two cars; switching to Hindi and back; dealer, city and tool pages; sitemap and robots; 404 for unknown listings |
| `journeys.spec.ts` | **Rule 8**: a customer without a verified mobile is asked to verify before enquiring. **Rules 4–5**: a customer enquires, the enquiry appears in their account, the dealer opens the lead, sees contact details locked, accepts and then sees the phone number. **Rule 1**: a seller creates a listing through the four-step editor (details, photo, RC document, submit); the public cannot see it; an admin approves it; it goes live |
| `dealer.spec.ts` | Every portal page opens for an owner; marking a car reserved; sales staff do not see billing |
| `admin.spec.ts` | All 22 admin sections render; a copied listing shows as high risk at the top of the queue, its signals are explained, a reviewer clears one and the score drops; approving a dealer document and verifying the dealer (**rule 2**); rejecting a listing with a reason; changing a setting and finding it in the audit log; report charts with their table view; a customer gets 403 from admin APIs |
| `mobile.spec.ts` | On a Pixel 7 viewport: menu, search, listing detail, and no horizontal overflow |

Writing this suite found and fixed three real bugs:
- Clicking a contact button before the signed-in user had loaded sent them to the login page. The buttons now stay disabled until the session is known.
- After saving a new listing's details, the editor could jump back a step mid-upload, because changing the address remounted it. It now updates the address without remounting.
- Switching language reloaded the page before the choice was saved to the user's profile.

## Automated: Docker Compose stack

The `compose` job in CI builds both images, starts the full stack (PostGIS, Redis, migrate, API, worker, web) with throwaway production secrets, seeds it, and checks that:
- every service is running and the migration finished;
- the home page, listing search and sitemap work through the web container;
- production refuses admin APIs to a staff session without two-factor sign-in.

## Manual test checklist before release

1. Sign in with a real Google account and a real Indian mobile number (MSG91 template approved).
2. Pay for a plan with Razorpay test keys; confirm the webhook is received and the invoice shows the correct GST split.
3. Receive SMS, WhatsApp and email notifications for a new lead, an approval and a rejection.
4. Install the PWA on Android Chrome and iOS Safari; open a saved vehicle offline; receive a push notification.
5. Switch to Hindi and walk through search, listing detail and enquiry.
6. Run the stack with `SEARCH_PROVIDER=opensearch` and reindex; compare result counts with the PostgreSQL provider.
7. Restore last night's backup into a scratch environment (see deployment.md).

## Next steps

- Component tests for the listing editor and the dealer import screen.
- Load test search and lead creation (k6) at the expected launch traffic.
- External penetration test (see security.md).
