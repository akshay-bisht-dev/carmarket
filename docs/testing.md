# Testing

## Automated: API integration tests

`apps/api/test`, run with Vitest against a real PostgreSQL and Redis (no mocks of the database). `globalSetup.ts` points at a separate `carmarket_test` database (override with `TEST_DATABASE_URL`), applies the migrations (Prisma creates the database if needed) and reseeds it, so tests exercise the real constraints, triggers and transactions.

```bash
npm test
```

Current result: **6 files, 47 tests, all passing** (about 45 seconds). CI (`.github/workflows/ci.yml`) runs type checks, these tests, both builds, a dependency audit and both Docker image builds on every push and pull request.

| File | What it proves |
|---|---|
| `auth.test.ts` | Email, OTP and refresh flows; weak-password and bad-OTP handling; refresh-token rotation with reuse detection; logout; **rule 8** (verified mobile before enquiries); MFA gate for privileged staff; permission separation between admin roles |
| `listings.test.ts` | **Rule 1** (photos + RC + admin approval before publication); significant edits return to review; price history; rejection with reason; contact reveal only for verified users; filters, facets, paging; PIN-code radius search; English and Hindi natural-language queries; suspended dealers hidden; compare limit; favourites and saved searches |
| `dealers.test.ts` | **Rule 2** (unverified dealers cannot publish); **rule 3** (one user, several dealerships, scoped access); **rule 9** (approval policies); sales-staff permission limits; CSV import with row errors and upserts; XLSX import; branches, staff, availability |
| `leads.test.ts` | **Rule 4** (automatic assignment to an eligible nearby dealer, credit charged); **rule 5** under concurrent assignment; contact details hidden until accepted; CRM pipeline; SLA expiry with refund and reassignment; admin override with refund; dispute refunds |
| `billing.test.ts` | Plan purchase end to end; CGST/SGST vs IGST; sequential invoice numbers; signature checks and idempotent capture; webhook signatures; refunds with **rule 10** history; featured listings charged to the wallet |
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

## Browser checks (Playwright)

The flows below were driven in Chromium against the seeded stack while building the web app. They are not yet a committed suite; turning them into `apps/web/e2e` specs is the first item under "Next steps".

| Area | Flow checked |
|---|---|
| Marketplace | Home, search with filters, listing detail (gallery, EMI, contact), compare, dealer page, city landing pages, tools, articles, 404s |
| Account | Login (email, OTP), favourites, saved searches, sell-your-car editor, security settings |
| Dealer portal | All 13 portal pages render for an owner; dealership switching |
| Admin | All 22 admin pages render without errors; approve and reject listings; approve a dealer document and verify the dealer; ledgered wallet adjustment; lead override options; review moderation; settings change and revert; catalogue drill-down to variants; audit entries recorded |

## Manual test checklist before release

1. Sign in with a real Google account and a real Indian mobile number (MSG91 template approved).
2. Pay for a plan with Razorpay test keys; confirm the webhook is received and the invoice shows the correct GST split.
3. Receive SMS, WhatsApp and email notifications for a new lead, an approval and a rejection.
4. Install the PWA on Android Chrome and iOS Safari; open a saved vehicle offline; receive a push notification.
5. Switch to Hindi and walk through search, listing detail and enquiry.
6. Run the stack with `SEARCH_PROVIDER=opensearch` and reindex; compare result counts with the PostgreSQL provider.
7. Restore last night's backup into a scratch environment (see deployment.md).

## Next steps

- Commit the Playwright flows as `apps/web/e2e` and run them in CI.
- Component tests for the listing editor and the dealer import screen.
- Load test search and lead creation (k6) at the expected launch traffic.
- External penetration test (see security.md).
