# Plug-and-Play Guide: Extending to Azure & GCP IAM

All business modules (`ServicesModule`, `ArtifactsModule`, `AuditModule`, `HealthModule`, and `PrismaService`) depend **only** on three NestJS DI tokens defined in `backend/src/cloud/cloud.constants.ts`:

- `CLOUD_IDENTITY_PROVIDER` -> `CloudIdentityProvider`
- `OBJECT_STORAGE_PROVIDER` -> `ObjectStorageProvider`
- `DB_IAM_AUTH_PROVIDER` -> `DatabaseIamAuthProvider`

`CloudModule` selects which implementation to bind based on `CLOUD_PROVIDER=aws|azure|gcp`.

---

## Adding Azure (Managed Identity / Workload Identity + Azurite / LocalStack Azure)

1. **Install Azure SDKs** in `backend/`:
   ```bash
   npm install @azure/identity @azure/storage-blob
   ```
2. **Implement the 3 interfaces** in `backend/src/cloud/providers/azure/`:
   - `AzureIdentityProvider`: Use `DefaultAzureCredential` (works with AKS Workload Identity, App Service / VM Managed Identity, and Azure CLI).
   - `AzureBlobStorageProvider`: Use `BlobServiceClient` with `DefaultAzureCredential` in production, or `AZURE_STORAGE_ENDPOINT` (`http://localhost:10000` for Azurite / `http://localhost:4566` for LocalStack Azure).
   - `AzurePostgresIamProvider`: Call `new DefaultAzureCredential().getToken('https://ossrdbms-aad.database.windows.net/.default')` to get an Entra ID access token for Azure Database for PostgreSQL!
3. **Wire them in `backend/src/cloud/cloud.module.ts`** under the `azure` key in the provider registry maps.
4. **Local Emulators for Azure**:
   - `localstack/localstack-azure` (already present in your local Docker images)
   - `mcr.microsoft.com/azure-storage/azurite` (Blob/Queue/Table emulator, also present locally)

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
