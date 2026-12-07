import { Injectable, NotImplementedException } from '@nestjs/common';
import type {
  CloudIdentity,
  CloudIdentityProvider,
} from '../../interfaces/cloud-identity.interface';
import type {
  DatabaseAuthTokenInfo,
  DatabaseIamAuthProvider,
  DatabaseTokenDiagnostics,
  DatabaseTokenRequest,
} from '../../interfaces/database-iam-auth.interface';
import type {
  GetObjectOutput,
  ObjectStorageProvider,
  PutObjectInput,
  StorageHealthStatus,
  StoredObject,
} from '../../interfaces/object-storage.interface';

/**
 * Plug-and-play scaffold for Google Cloud Workload Identity / IAM.
 *
 * To enable GCP:
 * 1. Install `google-auth-library`, `@google-cloud/storage`, and optionally `@google-cloud/cloud-sql-connector`.
 * 2. Replace these methods with `GoogleAuth` (supports GKE Workload Identity, Cloud Run/GCE metadata,
 *    and fake-gcs-server for local GCS emulation).
 * 3. For Cloud SQL IAM auth (`DB_AUTH_MODE=iam`), obtain an OAuth2 access token with scope
 *    `https://www.googleapis.com/auth/sqlservice.login` or use the Cloud SQL Node.js Connector.
 */
@Injectable()
export class GcpPlaceholderProvider
  implements CloudIdentityProvider, ObjectStorageProvider, DatabaseIamAuthProvider
{
  readonly providerName = 'gcp' as const;

  private notWired(capability: string): never {
    throw new NotImplementedException(
      `GCP provider scaffold invoked for ${capability}. Install google-auth-library and @google-cloud/storage and wire GCP providers in CloudModule (see docs/EXTENDING_AZURE_GCP.md).`,
    );
  }

  async getCallerIdentity(): Promise<CloudIdentity> {
    return this.notWired('CloudIdentityProvider.getCallerIdentity');
  }

  async ensureBucketExists(): Promise<void> {
    return this.notWired('ObjectStorageProvider.ensureBucketExists');
  }

  async putObject(_input: PutObjectInput): Promise<StoredObject> {
    return this.notWired('ObjectStorageProvider.putObject');
  }

  async getObject(_key: string): Promise<GetObjectOutput> {
    return this.notWired('ObjectStorageProvider.getObject');
  }

  async getSignedDownloadUrl(_key: string, _expiresInSeconds?: number): Promise<string> {
    return this.notWired('ObjectStorageProvider.getSignedDownloadUrl');
  }

  async listObjects(_prefix?: string): Promise<StoredObject[]> {
    return this.notWired('ObjectStorageProvider.listObjects');
  }

  async deleteObject(_key: string): Promise<void> {
    return this.notWired('ObjectStorageProvider.deleteObject');
  }

  async checkHealth(): Promise<StorageHealthStatus> {
    return {
      provider: 'gcp',
      healthy: false,
      bucket: process.env.GCP_STORAGE_BUCKET || 'cloudvault-artifacts',
      endpointMode: process.env.GCP_STORAGE_ENDPOINT ? 'emulator' : 'cloud',
      endpointUrl: process.env.GCP_STORAGE_ENDPOINT,
      error: 'GCP provider scaffold is not implemented yet (see docs/EXTENDING_AZURE_GCP.md).',
    };
  }

  async getAuthToken(_req: DatabaseTokenRequest): Promise<DatabaseAuthTokenInfo> {
    return this.notWired('DatabaseIamAuthProvider.getAuthToken');
  }

  getDiagnostics(): DatabaseTokenDiagnostics {
    return {
      provider: 'gcp',
      authMode: (process.env.DB_AUTH_MODE || 'password').toLowerCase() === 'iam' ? 'iam' : 'password',
      generationCount: 0,
    };
  }
}
