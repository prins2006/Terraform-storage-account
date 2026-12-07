import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AppConfig } from '../../../config/env.config';
import type {
  GetObjectOutput,
  ObjectStorageProvider,
  PutObjectInput,
  StorageHealthStatus,
  StoredObject,
} from '../../interfaces/object-storage.interface';
import { AwsCredentialsFactory } from './aws-credentials.factory';

@Injectable()
export class AwsS3Provider implements ObjectStorageProvider {
  readonly providerName = 'aws' as const;
  private readonly logger = new Logger(AwsS3Provider.name);
  private readonly bucket: string;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly credsFactory: AwsCredentialsFactory,
  ) {
    this.bucket = this.configService.get('storage', { infer: true }).bucket;
  }

  private createClient(usePublicEndpoint = false): S3Client {
    const aws = this.credsFactory.getAwsConfig();
    const endpoint = usePublicEndpoint ? aws.publicEndpointUrl : aws.endpointUrl;
    return new S3Client({
      region: aws.region,
      credentials: this.credsFactory.getCredentialProvider(),
      forcePathStyle: aws.s3ForcePathStyle,
      ...(endpoint ? { endpoint } : {}),
    });
  }

  async ensureBucketExists(): Promise<void> {
    const client = this.createClient();
    try {
      await client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      this.logger.warn(`Bucket "${this.bucket}" not found; creating it...`);
      await client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Created bucket "${this.bucket}"`);
    }
  }

  async putObject(input: PutObjectInput): Promise<StoredObject> {
    const client = this.createClient();
    await this.ensureBucketExists();
    const res = await client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        Metadata: input.metadata,
      }),
    );

    return {
      key: input.key,
      bucket: this.bucket,
      sizeBytes: input.body.byteLength,
      etag: res.ETag?.replace(/"/g, ''),
      contentType: input.contentType,
    };
  }

  async getObject(key: string): Promise<GetObjectOutput> {
    const client = this.createClient();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );

    if (!res.Body) {
      throw new Error(`Empty response body for object key: ${key}`);
    }

    const bytes = await res.Body.transformToByteArray();
    return {
      body: Buffer.from(bytes),
      contentType: res.ContentType || 'application/octet-stream',
      contentLength: res.ContentLength ?? bytes.byteLength,
    };
  }

  async getSignedDownloadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    const client = this.createClient(true);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
  }

  async listObjects(prefix?: string): Promise<StoredObject[]> {
    const client = this.createClient();
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
      }),
    );

    return (res.Contents || []).map((obj) => ({
      key: obj.Key || '',
      bucket: this.bucket,
      sizeBytes: obj.Size,
      etag: obj.ETag?.replace(/"/g, ''),
      lastModified: obj.LastModified?.toISOString(),
    }));
  }

  async deleteObject(key: string): Promise<void> {
    const client = this.createClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  async checkHealth(): Promise<StorageHealthStatus> {
    const aws = this.credsFactory.getAwsConfig();
    const client = this.createClient();
    try {
      await client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return {
        provider: 'aws',
        healthy: true,
        bucket: this.bucket,
        endpointMode: aws.endpointUrl ? 'emulator' : 'cloud',
        endpointUrl: aws.endpointUrl,
      };
    } catch (error) {
      return {
        provider: 'aws',
        healthy: false,
        bucket: this.bucket,
        endpointMode: aws.endpointUrl ? 'emulator' : 'cloud',
        endpointUrl: aws.endpointUrl,
        error: error instanceof Error ? error.message : 'Unknown S3 error',
      };
    }
  }
}
