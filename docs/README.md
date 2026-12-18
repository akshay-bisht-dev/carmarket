# Documentation

| Deliverable | Document |
|---|---|
| Requirements (scope traceability) | [requirements.md](requirements.md) |
| Architecture | [architecture.md](architecture.md) |
| Database ERD | [database/erd.md](database/erd.md) (generated) |
| Data dictionary | [database/data-dictionary.md](database/data-dictionary.md) (generated) |
| Database migrations | [`apps/api/prisma/migrations`](../apps/api/prisma/migrations) |
| API documentation | [api.md](api.md) and [api/openapi.json](api/openapi.json) (generated) |
| Testing | [testing.md](testing.md) |
| Deployment, backup & DR | [deployment.md](deployment.md) |
| Security & privacy | [security.md](security.md) |

Generated documents come from the code (`npm run docs:db` / `npm run docs:openapi` in `apps/api`), so regenerate them after schema or route changes instead of editing them.
