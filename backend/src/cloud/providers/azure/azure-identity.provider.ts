import { DefaultAzureCredential } from '@azure/identity';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/env.config';
import type {
  CloudIdentity,
  CloudIdentityProvider,
} from '../../interfaces/cloud-identity.interface';

interface AccessTokenClaims {
  oid?: string;
  tid?: string;
  appid?: string;
  azp?: string;
  exp?: number;
}

@Injectable()
export class AzureIdentityProvider implements CloudIdentityProvider {
  readonly providerName = 'azure' as const;
  private readonly credential: DefaultAzureCredential;

  constructor(configService: ConfigService<AppConfig, true>) {
    const azure = configService.get('azure', { infer: true });
    this.credential = new DefaultAzureCredential({
      managedIdentityClientId: azure.clientId,
    });
  }

  async getCallerIdentity(): Promise<CloudIdentity> {
    const token = await this.credential.getToken('https://management.azure.com/.default');
    if (!token) {
      throw new Error('Azure credential provider did not return a management access token');
    }

    const claims = this.readClaims(token.token);
    if (!claims.tid || !claims.oid) {
      throw new Error('Azure access token does not contain tenant and object identity claims');
    }

    const isManagedIdentity =
      Boolean(process.env.IDENTITY_ENDPOINT || process.env.MSI_ENDPOINT || process.env.AZURE_CLIENT_ID);

    return {
      provider: 'azure',
      accountId: claims.tid,
      principalId: claims.oid,
      arnOrResourceId: `azure://${claims.tid}/principals/${claims.oid}`,
      credentialSource: isManagedIdentity ? 'Azure Managed Identity' : 'DefaultAzureCredential',
      endpointMode: 'cloud',
      verifiedAt: new Date().toISOString(),
    };
  }

  private readClaims(accessToken: string): AccessTokenClaims {
    const payload = accessToken.split('.')[1];
    if (!payload) {
      throw new Error('Azure credential provider returned an invalid access token');
    }

    try {
      return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as AccessTokenClaims;
    } catch (error) {
      throw new Error('Could not read Azure access token identity claims', { cause: error });
    }
  }
}
