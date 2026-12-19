# Deployment

## Components

| Component | Image / process | Scales |
|---|---|---|
| Web | `infra/docker/web.Dockerfile` → Next.js standalone server, port 3000 | Horizontally, stateless |
| API | `infra/docker/api.Dockerfile` → `node dist/index.js`, port 4000 | Horizontally, stateless |
| Worker | Same image as the API, `node dist/worker.js` | 1+ (jobs are queue-based; the scheduler takes a Redis lock) |
| Migrations | Same image, `npx prisma migrate deploy` | One-off per release, before the new API starts |
| PostgreSQL 16 | Managed (RDS) or `postgis/postgis:16-3.4` | Vertical + read replica |
| Redis 7 | Managed (ElastiCache) or `redis:7-alpine` | Single primary with replica |
| Object storage | S3 (`STORAGE_DRIVER=s3`) or a local volume | — |
| OpenSearch (optional) | Amazon OpenSearch Service | Only if `SEARCH_PROVIDER=opensearch` |

## Configuration

All API settings are environment variables, validated at start-up (`apps/api/src/config/env.ts`); see `apps/api/.env.example` for the full list with comments. In `NODE_ENV=production` the API **refuses to start** if any of these still have development values: `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `RAZORPAY_WEBHOOK_SECRET`, `OTP_DEV_ECHO=true`, `MFA_ENFORCED=false`, `COOKIE_SECURE=false`.

The web app needs `API_INTERNAL_URL` (where the API is reachable from the web containers; it is also compiled into the proxy rewrites, so pass it as a build argument), `NEXT_PUBLIC_SITE_URL` and optionally `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

Generate secrets with:

```bash
openssl rand -base64 48
```

```bash
openssl rand -base64 32
```

(the first for `JWT_SECRET`, the second for the 32-byte `DATA_ENCRYPTION_KEY`). Store them in AWS Secrets Manager or SSM Parameter Store, never in the repository. **Back up `DATA_ENCRYPTION_KEY` separately: without it, encrypted registration numbers, VINs and MFA secrets cannot be read.**

## Docker Compose

For a production-like local stack or a single VM.

```bash
cp infra/docker/compose.env.example .env.compose
```

Fill in the `CHANGE_ME` values, then:

```bash
docker compose up -d --build
```

```bash
docker compose --profile search up -d
```

(the second command also starts OpenSearch). The `migrate` service applies migrations before the API and worker start. To load demo data into the compose database, run the seed from a checkout (after `npm install`): `DATABASE_URL=postgresql://carmarket:carmarket@localhost:5432/carmarket?schema=marketplace REDIS_URL=redis://localhost:6379 npm run db:seed`. Seeded photos are written to the checkout's `apps/api/storage`, not the container volume, so demo images do not show in the compose stack.

Status: verified in CI on every push. The `compose` job builds both images and starts the whole stack with throwaway production secrets. It seeds the stack and checks that every service is running, the migration finished, the web container serves pages, listings and the sitemap, and production refuses admin APIs without two-factor sign-in.

## AWS reference deployment (ap-south-1, Mumbai)

```mermaid
flowchart LR
  U[Users] --> CF[CloudFront + WAF]
  CF --> ALB[Application Load Balancer]
  ALB -->|/*| WEB[ECS Fargate: web]
  WEB -->|private| API[ECS Fargate: api]
  API --> RDS[(RDS PostgreSQL Multi-AZ)]
  API --> EC[(ElastiCache Redis)]
  API --> S3P[(S3 public media)]
  API --> S3X[(S3 private documents, SSE-KMS)]
  WRK[ECS Fargate: worker] --> RDS & EC
  CF -->|/media/*| S3P
```

| Concern | Recommendation |
|---|---|
| Network | VPC with public subnets for the ALB only; ECS tasks, RDS and Redis in private subnets; NAT for outbound calls (Razorpay, MSG91, WhatsApp, Google) |
| Compute | ECS Fargate services for web (2+ tasks), api (2+ tasks) and worker (1–2 tasks); a one-off task definition for migrations run by the deploy pipeline |
| Database | RDS PostgreSQL 16, Multi-AZ, storage encryption with KMS, automated backups with PITR (retention 14–35 days), Performance Insights |
| Redis | ElastiCache Redis 7 with in-transit encryption and a replica |
| Storage | Two S3 buckets: public media (served through CloudFront, `S3_PUBLIC_BASE_URL`) and private documents (block public access, SSE-KMS, accessed only through signed URLs from the API) |
| Edge | CloudFront with AWS WAF managed rules and rate-based rules; ACM certificates; HSTS |
| Secrets | Secrets Manager injected into task definitions |
| Observability | JSON logs (pino) to CloudWatch Logs with `x-request-id`; alarms on 5xx rate, p95 latency, `/ready` failures, queue depth, RDS CPU and storage |
| Data residency | Keep all personal data in ap-south-1 (DPDP Act) |

### Release pipeline

1. CI: `npm ci`, `npm run typecheck`, `npm test` (with Postgres and Redis service containers), `npm run build`.
2. Build and push both images to ECR, tagged with the commit SHA.
3. Run the migration task with the new image and wait for success. Migrations are forward-only and written to be compatible with the previous release (add columns first, remove them a release later).
4. Update the api and worker services, then web. ECS rolling deployments with the ALB health check on `/ready` (API) and `/` (web).
5. Roll back by redeploying the previous image tag; migrations stay applied, which is safe because of step 3's compatibility rule.

## Backup and disaster recovery

| Asset | Backup | RPO | RTO |
|---|---|---|---|
| PostgreSQL | RDS automated snapshots + PITR; daily snapshot copied to a second region (ap-southeast-1 or ap-south-2, Hyderabad) | ≤ 5 minutes (PITR) | ≤ 1 hour |
| Private documents (S3) | Versioning + cross-region replication; object lock for 30 days | ≤ 15 minutes | ≤ 1 hour |
| Public media (S3) | Versioning | ≤ 15 minutes | ≤ 1 hour |
| Redis | Not a system of record: cache, rate limits and in-flight jobs only. Jobs are rebuilt from the database (search reindex, scheduler) | n/a | Minutes |
| Secrets and `DATA_ENCRYPTION_KEY` | Secrets Manager with replication; offline escrow copy held by two officers | n/a | n/a |

**Restore drill (monthly):** restore the latest PITR into a scratch instance, point a staging API at it, run `GET /ready`, sign in as an admin, open a listing with documents and an invoice, and compare row counts of `payments`, `ledger_entries` and `audit_logs` with production. Record the time taken against the RTO.

**Regional failure:** promote the cross-region snapshot copy, deploy the same images in the secondary region from ECR replication, switch DNS. Ledger and audit tables are append-only, so a restored copy is internally consistent up to the recovery point.

## Operations runbook

| Situation | Action |
|---|---|
| Leads not being reassigned | Check the worker is running and the scheduler lock key in Redis is not stuck; the SLA job runs every minute |
| Search results stale (OpenSearch) | Enqueue a reindex (`search.index` jobs) or switch `SEARCH_PROVIDER=postgres`, which needs no index |
| Payment captured but plan not active | Look up the payment in `/admin/payments`; webhooks and client confirmation are idempotent, so replaying the Razorpay webhook is safe |
| Suspected account compromise | `/admin/users/{id}` → Suspend (revokes all sessions) and review `/admin/audit?actorId=…` |
| After deploying the fraud-monitoring migration | Run `npm run db:backfill-hashes -w @carmarket/api` once, from a checkout with the production `DATABASE_URL` and `DATA_ENCRYPTION_KEY` (the runtime image has no `tsx`), to hash registration numbers and VINs stored earlier. It only touches rows without a hash, so re-running is safe |
| Too many fraud flags, or too few | Tune `fraud.*` in `/admin/settings`; `fraud.holdScore` decides what is held from auto-approval |
| Privacy erasure request | `/admin/privacy` → Delete & complete (anonymises personal data, keeps the financial records the law requires) |
