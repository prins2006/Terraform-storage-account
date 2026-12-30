# AniVault — CI/CD Test CRUD App

A minimal, production-shaped **Anime Catalog & Watchlist** CRUD app built specifically for testing CI/CD pipelines, container builds, static SPA deployments (S3 + CloudFront), CORS, JWT auth/RBAC, and optional inter-service API-key communication.

## Architecture

Only **two** codebases (`frontend/` and `backend/`):

- **`frontend/`** — Plain **React + Vite** SPA (static `dist/` build, no Next.js/SSR). Ready for AWS S3 + CloudFront or nginx.
- **`backend/`** — Single **FastAPI** codebase with **two entrypoints** sharing the exact same models, schemas, DB engine, and repository:
  - `uvicorn app.main:app --port 8000` — Public API (auth, JWT, RBAC, admin seeding, CORS, anime CRUD).
  - `uvicorn app.internal_main:app --port 8001` — Internal service entrypoint (protected by `X-Internal-API-Key` using constant-time comparison + caller identity headers `X-User-Id` / `X-User-Role`).
- **PostgreSQL** — Exactly **2 tables**: `users` and `anime_entries`. Compatible with local Postgres, AWS RDS, Aurora PostgreSQL, and Azure Database for PostgreSQL Flexible Server using standard username/password + TLS (`DB_SSLMODE`).

### Solo vs Internal Service Mode

Controlled by `INTERNAL_SERVICE_USE` (also accepts `internal-service-use`):

- **`INTERNAL_SERVICE_USE=false` (default — solo mode):** `app.main:app` executes anime CRUD directly against PostgreSQL. `INTERNAL_SERVICE_URL` and `INTERNAL_SERVICE_API_KEY` are optional.
- **`INTERNAL_SERVICE_USE=true` (internal service mode):** `app.main:app` **requires** `INTERNAL_SERVICE_URL` and `INTERNAL_SERVICE_API_KEY` at startup (fails fast if missing) and delegates all `/api/anime*` reads/writes/stats to the internal entrypoint (`app.internal_main:app`) over HTTP with `X-Internal-API-Key`.

## Quick Start (Docker Compose)

1. Copy the root env template and set real passwords/keys:
   ```bash
   cp .env.example .env
   ```
2. Run in **solo mode** (no `internal-service` container):
   ```bash
   docker compose up --build
   ```
3. Run in **internal service mode** (self-contained file that adds `internal-service` from the same `backend/` image and sets `INTERNAL_SERVICE_USE=true`):
   ```bash
   docker compose -f docker-compose.internal.yml up --build
   ```
4. Open:
   - Frontend: `http://localhost:8080`
   - Backend API docs: `http://localhost:8000/docs`
   - Internal Service docs: `http://localhost:8001/docs` (business endpoints require `X-Internal-API-Key`)

## Cloud PostgreSQL (RDS / Aurora / Azure Flex)

No Entra ID or IAM auth required. Configure either `DATABASE_URL` or discrete `DB_*` variables:

```env
DB_HOST=<your-db-endpoint>
DB_PORT=5432
DB_NAME=anivault
DB_USER=<db-username>
DB_PASSWORD=<db-password>
DB_SSLMODE=require
# Optional for verify-full:
# DB_SSLROOTCERT=/path/to/ca-bundle.pem
```

Both `postgres://` and `postgresql://` URLs are automatically normalized to `postgresql+psycopg://`.

## Authentication & Authorization Matrix

No business endpoint is open:

| Endpoint | Access |
|---|---|
| `GET /health`, `/api/health` | Public (backend liveness) |
| `GET /ready`, `/api/ready` | Public (DB + internal-service readiness when enabled) |
| `GET /api/internal/health` | Public (dedicated internal-service health routed via backend; returns `disabled` in solo mode, `ok` when healthy, `503` when unreachable/invalid key) |
| `GET /internal/health` (on internal service port `8001`) | Requires valid `X-Internal-API-Key` (`401` missing, `403` invalid); checks DB connectivity |
| `GET /health` (on frontend port `8080`) | Public (nginx static SPA liveness) |
| `POST /api/auth/login` | Public (returns JWT Bearer token; no public registration) |
| `GET /api/auth/me` | Authenticated (`user` / `admin`) |
| `GET /api/anime`, `/api/anime/stats`, `/api/anime/{id}` | Authenticated (`user` / `admin`) |
| `POST /api/anime` | Authenticated (owner forced from JWT) |
| `PATCH /api/anime/{id}`, `DELETE /api/anime/{id}` | Owner **or** `admin` (403 otherwise) |
| `GET /api/users`, `PATCH /api/users/{id}/role` | `admin` only (403 for `user`) |
| `app.internal_main:app /internal/anime*` | Requires valid `X-Internal-API-Key` (401 missing, 403 invalid) |

The admin account is seeded idempotently on backend startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Static Frontend Deploy (S3 + CloudFront)

```bash
cd frontend
npm ci
VITE_API_BASE_URL=https://api.yourdomain.com npm run build
# Upload frontend/dist/ to S3 and set CloudFront custom error response:
# 403/404 -> /index.html (HTTP 200) for SPA routing.
```

Set `CORS_ORIGINS=https://your-cloudfront-domain.cloudfront.net` on the backend. Wildcard `*` is rejected because `allow_credentials=true`.

## Azure Container Apps Deployment

The Terraform configuration in `infra/terraform/` creates an Azure Container Apps environment, an Azure Container Registry, Azure Database for PostgreSQL Flexible Server, and Key Vault. The frontend is the only app with public ingress. Its nginx server proxies `/api/*` to the backend's private Container Apps ingress; the backend calls the private internal service. PostgreSQL has public access disabled and is reached over a delegated private subnet. Key Vault has a private endpoint and private DNS; Container Apps use a managed identity with the **Key Vault Secrets User** role to resolve secret references. The production apps do not consume the local `.env` file: Terraform generates the database password, JWT signing key, admin password, and internal-service API key directly as Key Vault secrets.

For convenience, Key Vault's public endpoint is enabled by default so Terraform can create those secrets when run from a workstation. To disable public access, run Terraform from a self-hosted runner or workstation connected to the VNet and set `key_vault_public_access_enabled=false`. Keep Terraform state encrypted and access-controlled because Terraform-managed secret values are also recorded in state. Local `.env` files are ignored by Git; commit only `.env.example` templates with placeholders.

The Terraform caller needs permission to create resource groups, networking, Container Apps, ACR, PostgreSQL, managed identities/role assignments, and Key Vault secrets (including the **Key Vault Secrets Officer** data-plane role). Terraform state contains generated secrets, so use a secured remote state backend for shared/production deployments; never commit state files.

Deployment is two-stage because Azure Container Apps needs the images to exist in ACR:

1. Authenticate and provision the infrastructure (no app images required yet):
   ```bash
   az login
   az account set --subscription "<subscription-id>"
   cd infra/terraform
   terraform init
   terraform apply
   ```
2. Build and push both images to the registry created in stage 1:
   ```bash
   REGISTRY="$(terraform output -raw container_registry)"
   az acr login --name "$(terraform output -raw container_registry_name)"
   docker build -t "$REGISTRY/anivault-backend:latest" ../../backend
   docker push "$REGISTRY/anivault-backend:latest"
   docker build --build-arg VITE_API_BASE_URL=/ -t "$REGISTRY/anivault-frontend:latest" ../../frontend
   docker push "$REGISTRY/anivault-frontend:latest"
   ```
3. Create the private backend/internal apps and public frontend:
   ```bash
   terraform apply -var="deploy_apps=true"
   terraform output -raw frontend_url
   terraform output -raw initial_admin_email
   terraform output -raw initial_admin_password
   ```

Set `admin_email` and `location` through `terraform.tfvars` or `-var` arguments as needed. Terraform generates the initial admin password; retrieve it via the sensitive output and store it securely. The default PostgreSQL SKU is a small burstable size; choose an appropriate SKU and backup/availability settings for production. The default local Terraform state is not suitable for team or production use.

## Security Note

- For simplicity in this static S3+CloudFront test app, the frontend stores the JWT access token in `localStorage`. For high-sensitivity production apps, consider `HttpOnly` + `Secure` + `SameSite` cookies with CSRF protection.

## Tests

```bash
# Run both public backend + internal entrypoint test suites
cd backend && pytest
```

```bash
# Frontend typecheck & production build
cd frontend && npm run typecheck && npm run build
```
