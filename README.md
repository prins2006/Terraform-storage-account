# Online Boutique — Multi-Cloud IAM & DevOps Practice E-Commerce App

An e-commerce application inspired by Google's [Online Boutique (`microservices-demo`)](https://github.com/GoogleCloudPlatform/microservices-demo) (Apache-2.0 theme, icons, and product catalog), engineered specifically for DevOps/SRE engineers to practice running real workloads with **cloud workload identities**, **object storage**, and **dual PostgreSQL authentication (`password` or provider-native IAM tokens)**.

---

## Architecture Overview

```
Browser (http://localhost:8080)
  │
  ▼
Frontend (React + Nginx Reverse Proxy :8080)
  ├── /api/v1/auth, /products, /categories, /currencies, /media, /diagnostics, /audit-logs
  │     └──► catalog-service (:3001)  [IAM Role: online-boutique-eks-irsa-role]
  │            ├── Reads/writes PostgreSQL (Product, User, AuditLog)
  │            └── Syncs & streams product images from S3 via IAM
  │
  └── /api/v1/cart, /api/v1/orders, /api/v1/orders-diagnostics
        └──► orders-service (:3002)   [IAM Role: online-boutique-ecs-task-role]
               ├── Calls catalog-service over HTTP to validate & reserve stock
               ├── Reads/writes PostgreSQL (CartItem, Order, OrderItem, AuditLog)
               └── Archives JSON order receipts to S3 via IAM
```

### Pluggable Cloud Provider Layer (`backend/src/cloud/`)
All application code depends only on NestJS DI tokens (`CLOUD_IDENTITY_PROVIDER`, `OBJECT_STORAGE_PROVIDER`, `DB_IAM_AUTH_PROVIDER`), switched via `CLOUD_PROVIDER=aws|azure|gcp`:
- **`aws` (Implemented)**: `fromNodeProviderChain`, STS identity, S3, and RDS IAM token signing. Tested locally with the official AWS emulator.
- **`azure` (Implemented)**: `DefaultAzureCredential`, Azure Blob Storage with user-delegation SAS URLs, and Azure Database for PostgreSQL Entra token support.
- **`gcp` (Scaffold)**: Provider methods are not implemented yet — see [docs/EXTENDING_AZURE_GCP.md](docs/EXTENDING_AZURE_GCP.md).

The production Azure deployment is defined in [infra/azure/](infra/azure/) and documented in [docs/DEPLOYMENT_AZURE_TERRAFORM.md](docs/DEPLOYMENT_AZURE_TERRAFORM.md). It deploys a globally routed Front Door/WAF frontend, private Container Apps services, private PostgreSQL and Blob Storage, Key Vault-backed secrets, and GitHub OIDC image publishing.

---

## Step-by-Step Quick Start (Docker Compose + Official AWS Emulator)

### Step 1: Start the Full Stack
From the repository root:

```bash
docker compose up -d --build
```

What happens automatically on first boot:
1. **`postgres`** starts PostgreSQL 16 and runs `infra/postgres/init-db.sh` (see explanation below).
2. **`aws-emulator`** starts AWS's official `aws-emulator` on `https://127.0.0.1:9297`, generating a local TLS CA (`ca.pem`) and instance credentials (`emulator_credentials`).
3. **`catalog-service`** runs:
   - `node scripts/init-aws-emulator.js` — creates the S3 bucket (`online-boutique-assets`), `OnlineBoutiqueAppPolicy`, and IAM roles (`online-boutique-eks-irsa-role`, `online-boutique-ecs-task-role`, `online-boutique-ec2-instance-role`).
   - `node scripts/migrate-with-auth.js` — runs `prisma migrate deploy` and `seed.js` (seeds 9 products + `admin` and `shopper` users).
   - Uploads the 9 seeded product `.jpg` images from `backend/assets/products/` into the S3 bucket.
4. **`orders-service`** starts on `:3002` assuming `online-boutique-ecs-task-role`.
5. **`frontend`** starts Nginx on `:8080`, serving the React storefront and routing API traffic to `:3001` and `:3002`.

### Step 2: Open the Storefront & Demo Accounts
- **Storefront UI:** http://localhost:8080
- **catalog-service Diagnostics:** http://localhost:3001/api/v1/diagnostics
- **orders-service Diagnostics:** http://localhost:3002/api/v1/diagnostics

Seeded Login Credentials (Prebuilt Users — No Self-Registration):
| Role | Username | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` | Full store access + **Manage Products** (publish/delete products & upload images to S3) |
| **Customer** | `shopper` | `shopper123` | Browse, cart, checkout, manage orders linked to user account |

---

## Step-by-Step: Manual Migrations & Seeding

If you run the services locally without Docker (or want to re-run migrations/seeding manually):

```bash
# 1. Start PostgreSQL and the official AWS Emulator
docker compose up -d postgres aws-emulator

# 2. Install backend dependencies and generate Prisma Client
cd backend
npm install
npx prisma generate

# 3. Compile TypeScript (including prisma/seed.ts)
npm run build
npx tsc prisma/seed.ts --outDir dist/prisma --module commonjs --target ES2022 --esModuleInterop --skipLibCheck

# 4a. Run migrations + seed in PASSWORD mode:
DB_AUTH_MODE=password \
DATABASE_URL="postgresql://app_user:app_secret_password@localhost:5432/cloudvault?schema=public" \
  npx prisma migrate deploy
DATABASE_URL="postgresql://app_user:app_secret_password@localhost:5432/cloudvault?schema=public" \
  node dist/prisma/seed.js

# 4b. OR run migrations + seed using the helper script (supports BOTH password and iam modes):
DB_AUTH_MODE=password DB_HOST=localhost DB_USER=app_user DB_PASSWORD=app_secret_password \
  RUN_DB_SEED=true node scripts/migrate-with-auth.js
```

To run the two backend services and frontend locally outside Docker:

```bash
# Terminal 1 (catalog-service on :3001)
cd backend && PORT=3001 npm run start:catalog

# Terminal 2 (orders-service on :3002)
cd backend && PORT=3002 CATALOG_SERVICE_URL=http://127.0.0.1:3001 npm run start:orders

# Terminal 3 (React Vite dev server on :5173)
cd frontend && npm install && npm run dev
```

---

## Switching Database Auth (`password` vs `iam`) & IAM Roles

### Switch PostgreSQL to IAM Authentication (`DB_AUTH_MODE=iam`)

```bash
DB_AUTH_MODE=iam DB_USER=iam_demo_user docker compose up -d catalog-service orders-service
```

In `iam` mode, `PrismaService` uses `@prisma/adapter-pg` + `pg.Pool` with an async `password` callback that calls `@aws-sdk/rds-signer` (`AwsRdsIamProvider`) using each service's assumed IAM role credentials.

### Switch Back to Password Authentication (`DB_AUTH_MODE=password`)

```bash
DB_AUTH_MODE=password DB_USER=app_user docker compose up -d catalog-service orders-service
```

### Switch Each Microservice's IAM Role

```bash
CATALOG_ASSUME_ROLE_ARN=arn:aws:iam::000000000000:role/online-boutique-ec2-instance-role \
ORDERS_ASSUME_ROLE_ARN=arn:aws:iam::000000000000:role/online-boutique-eks-irsa-role \
  docker compose up -d catalog-service orders-service
```

---

## FAQ: `infra/postgres/init-db.sh` & AWS RDS / Aurora

### What does `infra/postgres/init-db.sh` do?
`infra/postgres/init-db.sh` runs **only inside the local Docker `postgres` container** on first initialization:
1. Creates two local PostgreSQL users: `app_user` (for `DB_AUTH_MODE=password`) and `iam_demo_user` (for `DB_AUTH_MODE=iam`).
2. Grants database/schema privileges and sets mutual `ALTER DEFAULT PRIVILEGES` so tables created by either user are accessible by both.
3. Writes `pg_hba.conf` requiring `scram-sha-256` password auth for `app_user`, while setting `trust` for `iam_demo_user` locally — because vanilla open-source PostgreSQL does not ship with AWS RDS's proprietary IAM SigV4 token validator. Meanwhile, the Node.js backend still executes the full production `@aws-sdk/rds-signer` token-signing codepath.

### Do I need to run `init-db.sh` on AWS RDS or Aurora?
**No — do NOT run `init-db.sh` (especially `pg_hba.conf`) on AWS RDS or Aurora.**
On real AWS RDS / Aurora:
1. Enable **IAM DB authentication** on your RDS/Aurora cluster.
2. Connect once as the master user and run standard SQL to attach AWS's built-in `rds_iam` role:
   ```sql
   CREATE USER iam_app_user WITH LOGIN;
   GRANT rds_iam TO iam_app_user;
   GRANT ALL PRIVILEGES ON DATABASE cloudvault TO iam_app_user;
   GRANT ALL ON SCHEMA public TO iam_app_user;
   ```
3. Set `DB_AUTH_MODE=iam`, `DB_USER=iam_app_user`, and `DB_SSL_MODE=require`. See [docs/DEPLOYMENT_AWS.md](docs/DEPLOYMENT_AWS.md) for full EKS/ECS/EC2 instructions.

---

## What is "Recent Cloud & Storefront Audit Trail"?
The **Audit Trail** table in the **Cloud IAM & DB Ops** tab displays rows from the PostgreSQL `AuditLog` table. Every significant storefront or platform event (`CATALOG_SEEDED`, `USER_LOGGED_IN`, `USER_REGISTERED`, `PRODUCT_CREATED`, `ORDER_PLACED`, `DB_IAM_TOKEN_TESTED`) records:
- **Actor Identity (IAM)**: The exact AWS STS Role ARN (`arn:aws:sts::...:assumed-role/...`) that executed the request.
- **Cloud / DB Mode**: Whether the service ran against `aws` and `db:iam` vs `db:password`.
- **Metadata**: Action-specific details (SKU, order number, S3 key, etc.).

The number in parentheses — e.g., `Audit Trail (6)` — is simply the count of recent audit log entries displayed.

---

## Further Reading

- [Azure Terraform Deployment Guide](docs/DEPLOYMENT_AZURE_TERRAFORM.md)
- [AWS Production Deployment Guide (EKS IRSA, ECS Task Role, EC2, RDS IAM)](docs/DEPLOYMENT_AWS.md)
- [GCP Provider Extension Guide](docs/EXTENDING_AZURE_GCP.md)
>>>>>>> 9aad131 (Intial Commit)
