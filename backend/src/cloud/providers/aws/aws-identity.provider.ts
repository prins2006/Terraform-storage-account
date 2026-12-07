import { Injectable } from '@nestjs/common';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import type {
  CloudIdentity,
  CloudIdentityProvider,
} from '../../interfaces/cloud-identity.interface';
import { AwsCredentialsFactory } from './aws-credentials.factory';

@Injectable()
export class AwsIdentityProvider implements CloudIdentityProvider {
  readonly providerName = 'aws' as const;

  constructor(private readonly credsFactory: AwsCredentialsFactory) {}

  async getCallerIdentity(): Promise<CloudIdentity> {
    const aws = this.credsFactory.getAwsConfig();
    const sts = new STSClient({
      region: aws.region,
      credentials: this.credsFactory.getCredentialProvider(),
      ...(aws.endpointUrl ? { endpoint: aws.endpointUrl } : {}),
    });

    const identity = await sts.send(new GetCallerIdentityCommand({}));

    return {
      provider: 'aws',
      accountId: identity.Account || 'unknown',
      principalId: identity.UserId || 'unknown',
      arnOrResourceId: identity.Arn || 'unknown',
      credentialSource: this.credsFactory.detectCredentialSource(),
      endpointMode: aws.endpointUrl ? 'emulator' : 'cloud',
      endpointUrl: aws.endpointUrl,
      assumedRoleArn: aws.assumeRoleArn,
      verifiedAt: new Date().toISOString(),
    };
  }
}
