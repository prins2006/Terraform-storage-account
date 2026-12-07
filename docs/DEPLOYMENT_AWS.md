# Deploying Online Boutique to AWS with IAM Roles

Both `catalog-service` and `orders-service` use the AWS SDK v3 default credential provider chain (`fromNodeProviderChain`), so static `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` credentials are never needed in AWS production.

## 1. Environment Variables for Real AWS

Omit emulator-only variables (`AWS_ENDPOINT_URL`, `AWS_PUBLIC_ENDPOINT_URL`, `NODE_EXTRA_CA_CERTS`, `AWS_SHARED_CREDENTIALS_FILE`, `AWS_CONFIG_FILE`, `AWS_EMULATOR_INIT`) and set:

```env
CLOUD_PROVIDER=aws
AWS_REGION=us-east-1
AWS_S3_FORCE_PATH_STYLE=false
STORAGE_BUCKET=my-prod-online-boutique-assets
JWT_SECRET=<strong-random-secret>

# On orders-service, point to catalog-service internal Kubernetes/ECS DNS:
CATALOG_SERVICE_URL=http://catalog-service.online-boutique.svc.cluster.local:3001

# Database with RDS / Aurora IAM Auth:
DB_AUTH_MODE=iam
DB_HOST=mydb.cluster-xxxxxxxx.us-east-1.rds.amazonaws.com
DB_PORT=5432
DB_NAME=cloudvault
DB_USER=iam_app_user
DB_SSL_MODE=require
```

Or for password-based DB auth (e.g. password injected from AWS Secrets Manager):

```env
DB_AUTH_MODE=password
DB_USER=app_user
DB_PASSWORD=<secret-password>
DB_SSL_MODE=require
```

## 2. IAM Policy Required by the App Roles

Attach least-privilege policies to your EKS IRSA ServiceAccount Role, ECS Task Role, or EC2 Instance Profile:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": "arn:aws:s3:::my-prod-online-boutique-assets"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::my-prod-online-boutique-assets/*"
    },
    {
      "Effect": "Allow",
      "Action": ["rds-db:connect"],
      "Resource": "arn:aws:rds-db:us-east-1:123456789012:dbuser:db-ABCDEFGHIJKLMNOP/iam_app_user"
    }
  ]
}
```

## 3. PostgreSQL Setup on AWS RDS / Aurora

Do **not** run `infra/postgres/init-db.sh` on RDS or Aurora (that script is only for local Docker Postgres). Instead:

1. Enable **IAM DB authentication** on your RDS PostgreSQL instance or Aurora cluster.
2. Connect as the master DB user and create the IAM-mapped PostgreSQL role:

```sql
CREATE USER iam_app_user WITH LOGIN;
GRANT rds_iam TO iam_app_user;
GRANT ALL PRIVILEGES ON DATABASE cloudvault TO iam_app_user;
GRANT ALL ON SCHEMA public TO iam_app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO iam_app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO iam_app_user;
```

3. Set `DB_AUTH_MODE=iam`, `DB_USER=iam_app_user`, and `DB_SSL_MODE=require`.
   `PrismaService` mints and caches 15-minute RDS SigV4 tokens automatically via `@aws-sdk/rds-signer`.
