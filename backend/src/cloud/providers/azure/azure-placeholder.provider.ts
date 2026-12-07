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
 * Plug-and-play scaffold for Azure Managed Identity / Workload Identity.
 *
 * To enable Azure:
 * 1. Install `@azure/identity` and `@azure/storage-blob`.
 * 2. Replace these methods with `DefaultAzureCredential` (supports AKS Workload Identity,
 *    App Service/VM Managed Identity, and LocalStack Azure / Azurite for local dev).
 * 3. For PostgreSQL IAM auth (`DB_AUTH_MODE=iam`), request an Entra ID token for scope:
 *    `https://ossrdbms-aad.database.windows.net/.default`.
 */
@Injectable()
export class AzurePlaceholderProvider
  implements CloudIdentityProvider, ObjectStorageProvider, DatabaseIamAuthProvider
{
  readonly providerName = 'azure' as const;

  private notWired(capability: string): never {
    throw new NotImplementedException(
      `Azure provider scaffold invoked for ${capability}. Install @azure/identity and @azure/storage-blob and wire Azure providers in CloudModule (see docs/EXTENDING_AZURE_GCP.md).`,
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
      provider: 'azure',
      healthy: false,
      bucket: process.env.AZURE_STORAGE_CONTAINER || 'cloudvault-artifacts',
      endpointMode: process.env.AZURE_STORAGE_ENDPOINT ? 'emulator' : 'cloud',
      endpointUrl: process.env.AZURE_STORAGE_ENDPOINT,
      error: 'Azure provider scaffold is not implemented yet (see docs/EXTENDING_AZURE_GCP.md).',
    };
  }

  async getAuthToken(_req: DatabaseTokenRequest): Promise<DatabaseAuthTokenInfo> {
    return this.notWired('DatabaseIamAuthProvider.getAuthToken');
  }

  getDiagnostics(): DatabaseTokenDiagnostics {
    return {
      provider: 'azure',
      authMode: (process.env.DB_AUTH_MODE || 'password').toLowerCase() === 'iam' ? 'iam' : 'password',
      generationCount: 0,
    };
  }
}
