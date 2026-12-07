import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';
import type { AwsCredentialIdentity, AwsCredentialIdentityProvider } from '@aws-sdk/types';
import type { AppConfig } from '../../../config/env.config';

@Injectable()
export class AwsCredentialsFactory {
  private readonly logger = new Logger(AwsCredentialsFactory.name);
  private cachedAssumedCreds: (AwsCredentialIdentity & { expiration?: Date }) | null = null;

  constructor(private readonly configService: ConfigService<AppConfig, true>) {}

  getAwsConfig(): AppConfig['aws'] {
    return this.configService.get('aws', { infer: true });
  }

  detectCredentialSource(): string {
    const aws = this.getAwsConfig();
    if (aws.assumeRoleArn) {
      return `sts:AssumeRole (${aws.assumeRoleArn})`;
    }
    if (process.env.AWS_WEB_IDENTITY_TOKEN_FILE && process.env.AWS_ROLE_ARN) {
      return `eks-irsa (${process.env.AWS_ROLE_ARN})`;
    }
    if (
      process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
      process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI
    ) {
      return 'ecs-task-role';
    }
    if (aws.endpointUrl && process.env.AWS_SHARED_CREDENTIALS_FILE) {
      return 'aws-emulator-credentials-file';
    }
    if (process.env.AWS_ACCESS_KEY_ID && aws.endpointUrl) {
      return 'emulator-env-credentials';
    }
    if (process.env.AWS_ACCESS_KEY_ID) {
      return 'env-credentials';
    }
    return 'aws-default-provider-chain (EC2-IMDS / SSO / Profile)';
  }

  /**
   * Returns a dynamic AWS credential provider using the standard Node provider chain
   * (EKS IRSA -> ECS Task Role -> EC2 IMDSv2 -> Shared Config/Env), optionally chaining
   * an explicit STS AssumeRole when AWS_ASSUME_ROLE_ARN is configured.
   */
  getCredentialProvider(): AwsCredentialIdentityProvider {
    const aws = this.getAwsConfig();
    const baseProvider = fromNodeProviderChain({
      clientConfig: {
        region: aws.region,
        ...(aws.endpointUrl ? { endpoint: aws.endpointUrl } : {}),
      },
    });

    if (!aws.assumeRoleArn) {
      return baseProvider;
    }

    const assumeRoleArn = aws.assumeRoleArn;
    return async (): Promise<AwsCredentialIdentity> => {
      const now = Date.now();
      if (
        this.cachedAssumedCreds &&
        this.cachedAssumedCreds.expiration &&
        this.cachedAssumedCreds.expiration.getTime() - now > 60_000
      ) {
        return this.cachedAssumedCreds;
      }

      this.logger.log(`Assuming IAM role via STS: ${assumeRoleArn}`);
      const sts = new STSClient({
        region: aws.region,
        credentials: baseProvider,
        ...(aws.endpointUrl ? { endpoint: aws.endpointUrl } : {}),
      });

      const response = await sts.send(
        new AssumeRoleCommand({
          RoleArn: assumeRoleArn,
          RoleSessionName: aws.roleSessionName,
          DurationSeconds: 3600,
        }),
      );

      if (!response.Credentials?.AccessKeyId || !response.Credentials?.SecretAccessKey) {
        throw new Error(`STS AssumeRole returned incomplete credentials for ${assumeRoleArn}`);
      }

      this.cachedAssumedCreds = {
        accessKeyId: response.Credentials.AccessKeyId,
        secretAccessKey: response.Credentials.SecretAccessKey,
        sessionToken: response.Credentials.SessionToken,
        expiration: response.Credentials.Expiration,
      };

      return this.cachedAssumedCreds;
    };
  }
}
