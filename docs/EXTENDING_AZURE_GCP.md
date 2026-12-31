# Cloud Provider Support and GCP Extension Guide

Azure identity, Blob Storage, and PostgreSQL Entra-token adapters are implemented. The production Azure deployment, private-network topology, Key Vault secrets, and Terraform workflow are documented in [DEPLOYMENT_AZURE_TERRAFORM.md](./DEPLOYMENT_AZURE_TERRAFORM.md).

GCP remains a scaffold; its identity, storage, and database token methods are not implemented. The steps below describe the intended GCP extension.

All business modules (catalog, orders, audit, health, and `PrismaService`) depend **only** on three NestJS DI tokens defined in `backend/src/cloud/cloud.constants.ts`:

- `CLOUD_IDENTITY_PROVIDER` -> `CloudIdentityProvider`
- `OBJECT_STORAGE_PROVIDER` -> `ObjectStorageProvider`
- `DB_IAM_AUTH_PROVIDER` -> `DatabaseIamAuthProvider`

`CloudModule` selects which implementation to bind based on `CLOUD_PROVIDER=aws|azure|gcp`.

---

## Adding GCP (Workload Identity + Cloud Storage + Cloud SQL IAM)

1. **Install GCP SDKs** in `backend/`:
   ```bash
   npm install google-auth-library @google-cloud/storage
   ```
2. **Implement the 3 interfaces** in `backend/src/cloud/providers/gcp/`:
   - `GcpIdentityProvider`: Use `GoogleAuth` (`getCredentials()` / metadata server `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email`).
   - `GcpStorageProvider`: Use `new Storage({ apiEndpoint: gcp.endpointUrl })` for GCS (and `fsouza/fake-gcs-server` locally!).
   - `GcpCloudSqlIamProvider`: Call `new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/sqlservice.login'] }).getAccessToken()` (or use `@google-cloud/cloud-sql-connector` for IAM DB auth with Cloud SQL Auth Proxy).
3. **Wire them in `backend/src/cloud/cloud.module.ts`** under the `gcp` key.
4. **Local Emulators for GCP**:
   - **Object Storage (GCS):** `fsouza/fake-gcs-server`
   - **Pub/Sub, Firestore, Bigtable, Spanner:** Official `gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators`
   - **Cloud SQL Proxy / IAM:** `gcr.io/cloud-sql-connectors/cloud-sql-proxy`
