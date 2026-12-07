# AWS Console Setup: IAM Roles, Service Naming & Configuration

This guide provides the exact **IAM roles**, **policies**, **service names**, and **configurations** to set up in the AWS Console before deploying **Online Boutique** via GitHub Actions.

> **Architecture:** **S3 + CloudFront** (Frontend & `/api/*` routing) + **ALB** + **ECS Fargate** (Backend) + **ECR** + **RDS PostgreSQL (IAM Auth)** + **S3** (Assets) + **GitHub Actions (OIDC)**.

---

## 1. Naming & Configuration Reference

Use a consistent prefix (e.g., `online-boutique`) and region (e.g., `us-east-1`). Replace `<ACCOUNT_ID>`, `<REGION>`, `<GITHUB_ORG>`, and `<GITHUB_REPO>` with your actual values.

| AWS Service | Resource | Recommended Name / Value | Notes |
| :--- | :--- | :--- | :--- |
| **S3** | Asset Bucket | `online-boutique-assets-<ACCOUNT_ID>` | Must be globally unique. Block all public access. |
| **S3** | Frontend Bucket | `online-boutique-frontend-<ACCOUNT_ID>` | Static frontend build (`dist/`). Block all public access (served via CloudFront OAC). |
| **CloudFront** | Distribution | `online-boutique-cdn` | Default origin: Frontend S3 (OAC). Behavior `/api/*` → ALB origin. |
| **RDS** | PostgreSQL Instance | `online-boutique-db` | Engine: PostgreSQL 16. Enable **IAM DB authentication**. DB name: `cloudvault`. |
| **ECR** | Catalog Repo | `online-boutique/catalog-service` | Private repository. |
| **ECR** | Orders Repo | `online-boutique/orders-service` | Private repository. |
| **ECS** | Cluster | `online-boutique-cluster` | AWS Fargate (serverless). |
| **ECS** | Catalog Service | `catalog-service` | Port `3001`, desired count `1+`. |
| **ECS** | Orders Service | `orders-service` | Port `3002`, desired count `1+`. |
| **ECS** | Service Connect / Cloud Map | `online-boutique.local` | Enables `http://catalog-service:3001` internal DNS. |
| **ALB** | Load Balancer | `online-boutique-alb` | Internet-facing (or origin for CloudFront), routes `/api/catalog/*` → `catalog-service` and `/api/orders/*` → `orders-service`. |
| **Secrets Manager** | JWT Secret | `online-boutique/jwt-secret` | Plaintext or JSON key `JWT_SECRET`. |
| **CloudWatch** | Log Groups | `/ecs/online-boutique/catalog-service`<br>`/ecs/online-boutique/orders-service` | 7–30 days retention. |

---

## 2. IAM Roles to Create (AWS Console)

### Role 1: GitHub Actions OIDC Deploy Role
Allows GitHub Actions to authenticate to AWS **without static access keys**, push images to ECR, and update ECS services.

1. **Create OIDC Identity Provider** (if not already created in your account):
   - Go to **IAM → Identity providers → Add provider**
   - Provider type: **OpenID Connect**
   - Provider URL: `https://token.actions.githubusercontent.com`
   - Audience: `sts.amazonaws.com`
2. **Create Role:**
   - **IAM → Roles → Create role → Web identity**
   - Identity provider: `token.actions.githubusercontent.com`
   - Audience: `sts.amazonaws.com`
   - Role name: `online-boutique-github-actions-role`
3. **Trust Policy** (edit to restrict to your GitHub repo):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": "repo:<GITHUB_ORG>/<GITHUB_REPO>:*"
        }
      }
    }
  ]
}
```
4. **Permissions Policy** (inline policy `GitHubActionsDeployPolicy`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ecr:GetAuthorizationToken"
      ],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:GetDownloadUrlForLayer",
        "ecr:BatchGetImage",
        "ecr:PutImage",
        "ecr:InitiateLayerUpload",
        "ecr:UploadLayerPart",
        "ecr:CompleteLayerUpload"
      ],
      "Resource": [
        "arn:aws:ecr:<REGION>:<ACCOUNT_ID>:repository/online-boutique/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "ecs:DescribeServices",
        "ecs:DescribeTaskDefinition",
        "ecs:RegisterTaskDefinition",
        "ecs:UpdateService"
      ],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": [
        "arn:aws:iam::<ACCOUNT_ID>:role/online-boutique-ecs-execution-role",
        "arn:aws:iam::<ACCOUNT_ID>:role/online-boutique-catalog-task-role",
        "arn:aws:iam::<ACCOUNT_ID>:role/online-boutique-orders-task-role"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:GetBucketLocation"
      ],
      "Resource": "arn:aws:s3:::online-boutique-frontend-<ACCOUNT_ID>"
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::online-boutique-frontend-<ACCOUNT_ID>/*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "cloudfront:CreateInvalidation"
      ],
      "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<CLOUDFRONT_DISTRIBUTION_ID>"
    }
  ]
}
```

---

### Role 2: ECS Task Execution Role
Used by the **ECS agent** (not your app code) to pull Docker images from ECR, push logs to CloudWatch, and inject secrets from Secrets Manager.

- **IAM → Roles → Create role → AWS service → Elastic Container Service → Elastic Container Service Task**
- Role name: `online-boutique-ecs-execution-role`
- Attach AWS managed policy:
  - `AmazonECSTaskExecutionRolePolicy`
- Add inline policy `SecretsManagerReadPolicy` (if using Secrets Manager for `JWT_SECRET`):
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "secretsmanager:GetSecretValue"
      ],
      "Resource": "arn:aws:secretsmanager:<REGION>:<ACCOUNT_ID>:secret:online-boutique/*"
    }
  ]
}
```

---

### Role 3: `catalog-service` Task Role
Used by `catalog-service` at runtime to access S3 and connect to RDS PostgreSQL via IAM auth.

- **IAM → Roles → Create role → AWS service → Elastic Container Service → Elastic Container Service Task**
- Role name: `online-boutique-catalog-task-role`
- Add inline policy `CatalogServiceRuntimePolicy`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:GetBucketLocation"
      ],
      "Resource": "arn:aws:s3:::online-boutique-assets-<ACCOUNT_ID>"
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::online-boutique-assets-<ACCOUNT_ID>/*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "rds-db:connect"
      ],
      "Resource": "arn:aws:rds-db:<REGION>:<ACCOUNT_ID>:dbuser:<DB_RESOURCE_ID>/iam_app_user"
    }
  ]
}
```
> **Note:** `<DB_RESOURCE_ID>` is found in the RDS Console under **Configuration → Resource ID** (e.g., `db-ABCDEFGHIJKLMNOP`).

---

### Role 4: `orders-service` Task Role
Used by `orders-service` at runtime to connect to RDS PostgreSQL via IAM auth (and S3 if needed).

- **IAM → Roles → Create role → AWS service → Elastic Container Service → Elastic Container Service Task**
- Role name: `online-boutique-orders-task-role`
- Add inline policy `OrdersServiceRuntimePolicy`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:GetBucketLocation"
      ],
      "Resource": "arn:aws:s3:::online-boutique-assets-<ACCOUNT_ID>"
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": "arn:aws:s3:::online-boutique-assets-<ACCOUNT_ID>/*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "rds-db:connect"
      ],
      "Resource": "arn:aws:rds-db:<REGION>:<ACCOUNT_ID>:dbuser:<DB_RESOURCE_ID>/iam_app_user"
    }
  ]
}
```

---

## 3. Next Steps

Once you have created these roles and resources in the AWS Console:
1. Note down the **Role ARNs**, **RDS endpoint**, **DB Resource ID**, and **S3 bucket name**.
2. Add `AWS_ROLE_ARN` (the `online-boutique-github-actions-role` ARN) and `AWS_REGION` to your GitHub repository **Secrets / Variables**.
3. Let me know when you're ready, and we will create the GitHub Actions workflow (`.github/workflows/deploy.yml`) and ECS task definition files!
