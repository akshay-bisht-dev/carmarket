# API documentation

- **Base URL:** `/api/v1` (through the web origin, for example `https://www.example.in/api/v1`, or directly on the API service on port 4000).
- **Specification:** OpenAPI 3.1, generated from the same Zod schemas that validate requests. Live at `/api/docs/openapi.json` (with a route index at `/api/docs`) and exported to [api/openapi.json](api/openapi.json) by `npm run docs:openapi -w @carmarket/api`. Import it into Swagger UI, Postman or Insomnia.
- **Size:** 218 paths, 248 operations. An integration test fails if any registered route is missing from the document.

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON in and out; uploads are `multipart/form-data` |
| Money | Responses: integers in **paise** (`pricePaise`, `totalPaise`). Request fields named without the suffix (`price`, `amount`, `exShowroom`) are in **rupees** |
| IDs | UUID v4 |
| Time | ISO 8601 in UTC |
| Paging | `?page=1&pageSize=20` (max 100) → `{ items, total, page, pageSize, totalPages }` |
| Errors | `{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [...] } }` with codes such as `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `PHONE_NOT_VERIFIED`, `MFA_REQUIRED`, `MFA_SETUP_REQUIRED` |
| Tracing | Every response carries `x-request-id`, also written to the logs |
| Language | `Accept-Language: hi` or the user's saved locale for localised content |

## Authentication

| Flow | Endpoints |
|---|---|
| Email/password | `POST /auth/register`, `POST /auth/login`, `POST /auth/password/forgot`, `POST /auth/password/reset` |
| Mobile OTP | `POST /auth/otp/request` → `POST /auth/otp/verify`; to verify a phone on an existing account, `POST /auth/phone/request` → `POST /auth/phone/verify` |
| Google | `POST /auth/google` with a Google ID token |
| Session | `POST /auth/refresh` (rotates the refresh token), `POST /auth/logout`, `GET/PATCH /auth/me`, `GET /auth/sessions`, `DELETE /auth/sessions/{id}`, `POST /auth/password/change` |
| MFA | `POST /auth/mfa/setup`, `POST /auth/mfa/enable`, `POST /auth/mfa/verify`, `POST /auth/mfa/disable` |

Browsers receive `cm_at` (access, 15 minutes) and `cm_rt` (refresh, 30 days, path `/api/v1/auth`) as `HttpOnly` cookies. Other clients can send `Authorization: Bearer <accessToken>` from the login response. Reusing an old refresh token revokes every session of that user.

**Dealer routes** (`/dealer/*`) act on one dealership, chosen with the `x-dealer-id` header; the caller must be an active member with the right member permission (`inventory.write`, `leads.write`, `billing.manage`, …).

**Admin routes** (`/admin/*`) require a staff permission and, for privileged roles, a session that passed TOTP.

## Operations by area

| Area (OpenAPI tag) | Operations | Examples |
|---|---|---|
| Auth, My account | 37 | sign-in flows, profile, favourites, saved searches, my listings, my enquiries |
| Catalogue, Geography, Content | 13 | `GET /catalog/brands`, `GET /catalog/models/{brand}/{model}`, `GET /geo/pincodes/{code}` |
| Listings, Leads, Reviews, Inspections, Support | 20 | `GET /listings?q=diesel suv under 10 lakh`, `POST /listings/{id}/contact`, `POST /leads`, `PUT /reviews/models/{modelId}` |
| Pricing & finance tools, Finance & insurance | 8 | `GET /pricing/on-road`, `GET /pricing/emi`, `POST /pricing/valuation`, `GET /partners/offers` |
| Dealer portal, inventory, leads & CRM, billing | 51 | `POST /dealer/inventory/import`, `POST /dealer/leads/{id}/accept`, `POST /dealer/billing/checkout` |
| Notifications, Growth, Privacy & consent, Files | 14 | `POST /notifications/push/subscribe`, `POST /privacy/requests` |
| Admin (all) | 98 | approvals, verification, lead override, refunds, catalogue, pricing, CMS, reports, settings, audit, fraud review (`/admin/risk/*`) |
| Webhooks | 1 | `POST /webhooks/razorpay` (HMAC signature required) |

The OpenAPI file is the authoritative list, with request and response schemas, permissions and rate limits for each operation.

## Rate limits

Sensitive routes declare limits (Redis fixed window, keyed by IP or user): login, OTP request and verify, password reset, lead creation, contact reveal, reports and uploads among them. Exceeding a limit returns `429 RATE_LIMITED`. The limiter fails open if Redis is unavailable, so an outage degrades protection rather than availability.

## Webhooks

`POST /api/v1/webhooks/razorpay` verifies `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET`; captures and refunds are idempotent, so retries are safe.

## Health

`GET /health` (process up) and `GET /ready` (database and Redis reachable; 503 when degraded) sit outside `/api/v1` for load balancers.
