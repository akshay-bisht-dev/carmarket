# CarMarket

An automotive marketplace for India: new and used cars, dealer inventory and leads, subscriptions with GST invoices, and a full admin back office. English and Hindi, prices in INR, delivered as a responsive website and installable PWA.

| App | Path | What it is |
|---|---|---|
| Customer marketplace | `apps/web` (`/`, `/cars`, `/new-cars`, `/account`, …) | Search, compare, enquire, sell your car, tools |
| Dealer & seller portal | `apps/web` (`/dealer/*`, `/account/listings`) | Onboarding, inventory, CSV import, leads CRM, billing |
| Admin panel | `apps/web` (`/admin/*`) | Approvals, verification, catalogue, leads, payments, moderation, reports |
| API | `apps/api` | Express 5 modular monolith, `/api/v1`, OpenAPI at `/api/docs` |

**Stack:** Next.js 16 · Node.js + Express 5 · PostgreSQL 16 (Prisma 7 with the `pg` driver adapter) · Redis (cache, rate limits, BullMQ) · optional OpenSearch · S3-compatible storage · Razorpay.

## Quick start (local)

Prerequisites: Git, Node.js 22 and Docker (for PostgreSQL and Redis). Run each command from the repository root.

```bash
git clone https://github.com/akshay-bisht-dev/carmarket.git
```

```bash
cd carmarket
```

```bash
npm install
```

```bash
npm run services:up
```

```bash
cp apps/api/.env.example apps/api/.env
```

```bash
npm run db:migrate && npm run db:seed
```

Then start the API and the website, each in its own terminal:

```bash
npm run dev:api
```

```bash
npm run dev:web
```

Open http://localhost:3000. API docs: http://localhost:3000/api/docs. Stop the database and Redis with `npm run services:down` (data is kept; add `-v` to the underlying `docker compose -f docker-compose.dev.yml down` to wipe it). On Windows, use `copy` instead of `cp`.

Already have PostgreSQL 16 and Redis 7 installed? Skip `services:up` and set `DATABASE_URL` / `REDIS_URL` in `apps/api/.env`.

To run the whole stack in containers instead, see [docs/deployment.md](docs/deployment.md#docker-compose).

### Seeded accounts (password `Password@123`)

| Email | Role |
|---|---|
| `admin@carmarket.local` | Super admin |
| `moderator@carmarket.local`, `finance@carmarket.local`, `support@carmarket.local` | Scoped staff roles |
| `dealer@carmarket.local` | Owner of Pune Auto Hub, manager at Mumbai Motors (one user, two dealerships) |
| `dealer2@carmarket.local` | Owner of Mumbai Motors and Bengaluru Car Point |
| `sales@carmarket.local` | Sales staff at Pune Auto Hub (limited permissions) |
| `newdealer@carmarket.local` | Owner of a dealership awaiting verification |
| `customer@carmarket.local` | Customer with a verified mobile |
| `seller@carmarket.local` | Individual seller with listings awaiting approval |
| `unverified@carmarket.local` | Customer without a verified mobile (cannot enquire) |

In development, OTP codes are returned in the API response (`devCode`) and shown on the login screen; SMS, WhatsApp, email and payments use console or mock drivers.

## Repository layout

```
apps/api      Express API, Prisma schema & migrations, seed, worker, integration tests
apps/web      Next.js app: marketplace, account area, dealer portal, admin panel, PWA
docs/         Requirements, architecture, ERD, data dictionary, API, testing, deployment, security
infra/docker  Dockerfiles and the compose environment template
```

## Common scripts

| Command | Does |
|---|---|
| `npm run dev:api` / `npm run dev:web` | Run API (port 4000) / web (port 3000) in watch mode |
| `npm run worker` | Background worker (when `QUEUE_MODE=bullmq`) |
| `npm test` | API integration tests (needs Postgres + Redis) |
| `npm run e2e -w @carmarket/web` | Browser end-to-end tests against the running stack (reseeds its database) |
| `npm run typecheck` | Type-check both apps |
| `npm run build` | Production build of both apps |
| `npm run docs:openapi -w @carmarket/api` | Regenerate `docs/api/openapi.json` |
| `npm run docs:db -w @carmarket/api` | Regenerate the ERD and data dictionary |

## Documentation

Start at [docs/README.md](docs/README.md).
