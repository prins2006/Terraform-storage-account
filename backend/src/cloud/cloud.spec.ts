import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  CLOUD_IDENTITY_PROVIDER,
  DB_IAM_AUTH_PROVIDER,
  OBJECT_STORAGE_PROVIDER,
} from './cloud.constants';
import { CloudModule } from './cloud.module';
import envConfig, { type AppConfig } from '../config/env.config';
import { AwsIdentityProvider } from './providers/aws/aws-identity.provider';
import { AwsRdsIamProvider } from './providers/aws/aws-rds-iam.provider';
import { AwsS3Provider } from './providers/aws/aws-s3.provider';
import { AzureBlobProvider } from './providers/azure/azure-blob.provider';
import { AzureIdentityProvider } from './providers/azure/azure-identity.provider';
import { AzurePostgresIamProvider } from './providers/azure/azure-postgres-iam.provider';
import { GcpPlaceholderProvider } from './providers/gcp/gcp-placeholder.provider';

describe('CloudModule plug-and-play registry', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('wires AWS providers when CLOUD_PROVIDER=aws', async () => {
    process.env.CLOUD_PROVIDER = 'aws';
    process.env.AWS_REGION = 'us-east-1';
    process.env.AWS_ACCESS_KEY_ID = 'test';
    process.env.AWS_SECRET_ACCESS_KEY = 'test';

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, load: [envConfig] }), CloudModule],
    }).compile();

    expect(moduleRef.get(CLOUD_IDENTITY_PROVIDER)).toBeInstanceOf(AwsIdentityProvider);
    expect(moduleRef.get(OBJECT_STORAGE_PROVIDER)).toBeInstanceOf(AwsS3Provider);
    expect(moduleRef.get(DB_IAM_AUTH_PROVIDER)).toBeInstanceOf(AwsRdsIamProvider);
  });

  it('wires Azure providers when CLOUD_PROVIDER=azure', async () => {
    process.env.CLOUD_PROVIDER = 'azure';

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, load: [envConfig] }), CloudModule],
    }).compile();

    expect(moduleRef.get(CLOUD_IDENTITY_PROVIDER)).toBeInstanceOf(AzureIdentityProvider);
    expect(moduleRef.get(OBJECT_STORAGE_PROVIDER)).toBeInstanceOf(AzureBlobProvider);
    expect(moduleRef.get(DB_IAM_AUTH_PROVIDER)).toBeInstanceOf(AzurePostgresIamProvider);
  });

  it('wires GCP scaffold when CLOUD_PROVIDER=gcp', async () => {
    process.env.CLOUD_PROVIDER = 'gcp';

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, load: [envConfig] }), CloudModule],
    }).compile();

    expect(moduleRef.get(CLOUD_IDENTITY_PROVIDER)).toBeInstanceOf(GcpPlaceholderProvider);
  });

  it('generates and caches an AWS RDS SigV4 IAM auth token', async () => {
    process.env.CLOUD_PROVIDER = 'aws';
    process.env.DB_AUTH_MODE = 'iam';
    process.env.AWS_REGION = 'us-east-1';
    process.env.AWS_ACCESS_KEY_ID = 'test';
    process.env.AWS_SECRET_ACCESS_KEY = 'test';

    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, load: [envConfig] }), CloudModule],
    }).compile();

    const rdsIam = moduleRef.get<AwsRdsIamProvider>(DB_IAM_AUTH_PROVIDER);
    const config = moduleRef.get<ConfigService<AppConfig, true>>(ConfigService);
    expect(config.get('database', { infer: true }).authMode).toBe('iam');

    const first = await rdsIam.getAuthToken({
      host: 'mydb.cluster-xyz.us-east-1.rds.amazonaws.com',
      port: 5432,
      user: 'iam_demo_user',
      database: 'cloudvault',
    });

    expect(first.cached).toBe(false);
    expect(first.token).toContain('Action=connect');
    expect(first.token).toContain('DBUser=iam_demo_user');
    expect(first.token).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');

    const second = await rdsIam.getAuthToken({
      host: 'mydb.cluster-xyz.us-east-1.rds.amazonaws.com',
      port: 5432,
      user: 'iam_demo_user',
      database: 'cloudvault',
    });
    expect(second.cached).toBe(true);
    expect(second.token).toBe(first.token);
  });
});
