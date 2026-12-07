export interface StoredObject {
  key: string;
  bucket: string;
  sizeBytes?: number;
  etag?: string;
  contentType?: string;
  lastModified?: string;
}

export interface StorageHealthStatus {
  provider: 'aws' | 'azure' | 'gcp';
  healthy: boolean;
  bucket: string;
  endpointMode: 'emulator' | 'cloud';
  endpointUrl?: string;
  error?: string;
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface GetObjectOutput {
  body: Buffer;
  contentType: string;
  contentLength?: number;
}

export interface ObjectStorageProvider {
  readonly providerName: 'aws' | 'azure' | 'gcp';
  ensureBucketExists(): Promise<void>;
  putObject(input: PutObjectInput): Promise<StoredObject>;
  getObject(key: string): Promise<GetObjectOutput>;
  getSignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  listObjects(prefix?: string): Promise<StoredObject[]>;
  deleteObject(key: string): Promise<void>;
  checkHealth(): Promise<StorageHealthStatus>;
}
