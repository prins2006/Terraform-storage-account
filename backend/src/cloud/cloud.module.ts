import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig, CloudProviderType } from '../config/env.config';
import {
  CLOUD_IDENTITY_PROVIDER,
  DB_IAM_AUTH_PROVIDER,
  OBJECT_STORAGE_PROVIDER,
} from './cloud.constants';
import type { CloudIdentityProvider } from './interfaces/cloud-identity.interface';
import type { DatabaseIamAuthProvider } from './interfaces/database-iam-auth.interface';
import type { ObjectStorageProvider } from './interfaces/object-storage.interface';
import { AwsCredentialsFactory } from './providers/aws/aws-credentials.factory';
import { AwsIdentityProvider } from './providers/aws/aws-identity.provider';
import { AwsRdsIamProvider } from './providers/aws/aws-rds-iam.provider';
import { AwsS3Provider } from './providers/aws/aws-s3.provider';
import { AzurePlaceholderProvider } from './providers/azure/azure-placeholder.provider';
import { GcpPlaceholderProvider } from './providers/gcp/gcp-placeholder.provider';

@Global()
@Module({
  providers: [
    AwsCredentialsFactory,
    AwsIdentityProvider,
    AwsS3Provider,
    AwsRdsIamProvider,
    AzurePlaceholderProvider,
    GcpPlaceholderProvider,
    {
      provide: CLOUD_IDENTITY_PROVIDER,
      inject: [ConfigService, AwsIdentityProvider, AzurePlaceholderProvider, GcpPlaceholderProvider],
      useFactory: (
        configService: ConfigService<AppConfig, true>,
        aws: AwsIdentityProvider,
        azure: AzurePlaceholderProvider,
        gcp: GcpPlaceholderProvider,
      ): CloudIdentityProvider => {
        const provider = configService.get('cloudProvider', { infer: true });
        const registry: Record<CloudProviderType, CloudIdentityProvider> = {
          aws,
          azure,
          gcp,
        };
        return registry[provider];
      },
    },
    {
      provide: OBJECT_STORAGE_PROVIDER,
      inject: [ConfigService, AwsS3Provider, AzurePlaceholderProvider, GcpPlaceholderProvider],
      useFactory: (
        configService: ConfigService<AppConfig, true>,
        aws: AwsS3Provider,
        azure: AzurePlaceholderProvider,
        gcp: GcpPlaceholderProvider,
      ): ObjectStorageProvider => {
        const provider = configService.get('cloudProvider', { infer: true });
        const registry: Record<CloudProviderType, ObjectStorageProvider> = {
          aws,
          azure,
          gcp,
        };
        return registry[provider];
      },
    },
    {
      provide: DB_IAM_AUTH_PROVIDER,
      inject: [ConfigService, AwsRdsIamProvider, AzurePlaceholderProvider, GcpPlaceholderProvider],
      useFactory: (
        configService: ConfigService<AppConfig, true>,
        aws: AwsRdsIamProvider,
        azure: AzurePlaceholderProvider,
        gcp: GcpPlaceholderProvider,
      ): DatabaseIamAuthProvider => {
        const provider = configService.get('cloudProvider', { infer: true });
        const registry: Record<CloudProviderType, DatabaseIamAuthProvider> = {
          aws,
          azure,
          gcp,
        };
        return registry[provider];
      },
    },
  ],
  exports: [
    CLOUD_IDENTITY_PROVIDER,
    OBJECT_STORAGE_PROVIDER,
    DB_IAM_AUTH_PROVIDER,
    AwsCredentialsFactory,
  ],
})
export class CloudModule {}
