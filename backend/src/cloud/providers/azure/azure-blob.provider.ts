import { DefaultAzureCredential } from '@azure/identity';
import {
  BlobSASPermissions,
  BlobServiceClient,
  SASProtocol,
  generateBlobSASQueryParameters,
} from '@azure/storage-blob';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/env.config';
import type {
  GetObjectOutput,
  ObjectStorageProvider,
  PutObjectInput,
  StorageHealthStatus,
  StoredObject,
} from '../../interfaces/object-storage.interface';

@Injectable()
export class AzureBlobProvider implements ObjectStorageProvider {
  readonly providerName = 'azure' as const;
  private readonly bucket: string;
  private readonly storageAccount?: string;
  private readonly endpoint?: string;
  private readonly publicEndpoint?: string;
  private readonly credential: DefaultAzureCredential;

  constructor(configService: ConfigService<AppConfig, true>) {
    const azure = configService.get('azure', { infer: true });
    this.bucket = azure.storageContainer;
    this.storageAccount = azure.storageAccount;
    this.endpoint = azure.endpointUrl;
    this.publicEndpoint = azure.publicEndpointUrl;
    this.credential = new DefaultAzureCredential({
      managedIdentityClientId: azure.clientId,
    });
  }

  private getServiceClient(): BlobServiceClient {
    const endpoint =
      this.endpoint ||
      (this.storageAccount
        ? `https://${this.storageAccount}.blob.core.windows.net`
        : undefined);
    if (!endpoint) {
      throw new Error('AZURE_STORAGE_ACCOUNT or AZURE_STORAGE_ENDPOINT must be configured');
    }
    return new BlobServiceClient(endpoint, this.credential);
  }

  async ensureBucketExists(): Promise<void> {
    const exists = await this.getServiceClient().getContainerClient(this.bucket).exists();
    if (!exists) {
      throw new Error(`Azure Blob container "${this.bucket}" does not exist`);
    }
  }

  async putObject(input: PutObjectInput): Promise<StoredObject> {
    const blob = this.getServiceClient().getContainerClient(this.bucket).getBlockBlobClient(input.key);
    const response = await blob.uploadData(input.body, {
      blobHTTPHeaders: { blobContentType: input.contentType },
      metadata: input.metadata,
    });
    return {
      key: input.key,
      bucket: this.bucket,
      sizeBytes: input.body.byteLength,
      etag: response.etag,
      contentType: input.contentType,
    };
  }

  async getObject(key: string): Promise<GetObjectOutput> {
    const response = await this.getServiceClient()
      .getContainerClient(this.bucket)
      .getBlobClient(key)
      .download(0);

    if (!response.readableStreamBody) {
      throw new Error(`Empty response body for Azure Blob key: ${key}`);
    }

    const chunks: Buffer[] = [];
    for await (const chunk of response.readableStreamBody) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const body = Buffer.concat(chunks);
    return {
      body,
      contentType: response.contentType || 'application/octet-stream',
      contentLength: response.contentLength ?? body.byteLength,
    };
  }

  async getSignedDownloadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const service = this.getServiceClient();
    const now = Date.now();
    const startsOn = new Date(now - 5 * 60_000);
    const expiresOn = new Date(now + Math.min(Math.max(expiresInSeconds, 1), 7 * 24 * 60 * 60) * 1000);
    const delegationKey = await service.getUserDelegationKey(startsOn, expiresOn);
    const client = service.getContainerClient(this.bucket).getBlobClient(key);
    const sas = generateBlobSASQueryParameters(
      {
        containerName: this.bucket,
        blobName: key,
        permissions: BlobSASPermissions.parse('r'),
        startsOn,
        expiresOn,
        protocol: SASProtocol.Https,
      },
      delegationKey,
      new URL(service.url).hostname.split('.')[0],
    ).toString();

    const url = new URL(client.url);
    if (this.publicEndpoint) {
      const publicBase = new URL(this.publicEndpoint);
      url.protocol = publicBase.protocol;
      url.host = publicBase.host;
    }
    url.search = sas;
    return url.toString();
  }

  async listObjects(prefix?: string): Promise<StoredObject[]> {
    const container = this.getServiceClient().getContainerClient(this.bucket);
    const objects: StoredObject[] = [];
    for await (const blob of container.listBlobsFlat({ prefix })) {
      objects.push({
        key: blob.name,
        bucket: this.bucket,
        sizeBytes: blob.properties.contentLength,
        etag: blob.properties.etag,
        lastModified: blob.properties.lastModified?.toISOString(),
      });
    }
    return objects;
  }

  async deleteObject(key: string): Promise<void> {
    await this.getServiceClient().getContainerClient(this.bucket).deleteBlob(key);
  }

  async checkHealth(): Promise<StorageHealthStatus> {
    try {
      const exists = await this.getServiceClient().getContainerClient(this.bucket).exists();
      return {
        provider: 'azure',
        healthy: exists,
        bucket: this.bucket,
        endpointMode: this.endpoint ? 'emulator' : 'cloud',
        endpointUrl: this.endpoint,
        ...(!exists ? { error: `Azure Blob container "${this.bucket}" does not exist` } : {}),
      };
    } catch (error) {
      return {
        provider: 'azure',
        healthy: false,
        bucket: this.bucket,
        endpointMode: this.endpoint ? 'emulator' : 'cloud',
        endpointUrl: this.endpoint,
        error: error instanceof Error ? error.message : 'Unknown Azure Blob Storage error',
      };
    }
  }
}
