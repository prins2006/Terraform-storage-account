import { DefaultAzureCredential } from '@azure/identity';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/env.config';
import type {
  DatabaseAuthTokenInfo,
  DatabaseIamAuthProvider,
  DatabaseTokenDiagnostics,
  DatabaseTokenRequest,
} from '../../interfaces/database-iam-auth.interface';

interface CachedToken {
  token: string;
  cacheKey: string;
  generatedAtMs: number;
  expiresAtMs: number;
}

@Injectable()
export class AzurePostgresIamProvider implements DatabaseIamAuthProvider {
  readonly providerName = 'azure' as const;
  private readonly credential: DefaultAzureCredential;
  private cached: CachedToken | null = null;
  private generationCount = 0;
  private readonly authMode: 'iam' | 'password';

  constructor(private readonly configService: ConfigService<AppConfig, true>) {
    const azure = configService.get('azure', { infer: true });
    this.authMode =
      configService.get('database', { infer: true }).authMode === 'iam' ? 'iam' : 'password';
    this.credential = new DefaultAzureCredential({
      managedIdentityClientId: azure.clientId,
    });
  }

  async getAuthToken(req: DatabaseTokenRequest): Promise<DatabaseAuthTokenInfo> {
    const cacheKey = `${req.host}:${req.port}:${req.user}`;
    const now = Date.now();
    if (this.cached?.cacheKey === cacheKey && this.cached.expiresAtMs - now > 60_000) {
      return {
        token: this.cached.token,
        provider: 'azure',
        expiresAt: new Date(this.cached.expiresAtMs).toISOString(),
        cached: true,
        tokenPreview: this.maskToken(this.cached.token),
      };
    }

    const token = await this.credential.getToken(
      'https://ossrdbms-aad.database.windows.net/.default',
    );
    if (!token) {
      throw new Error('Azure credential provider did not return a PostgreSQL access token');
    }

    this.cached = {
      token: token.token,
      cacheKey,
      generatedAtMs: now,
      expiresAtMs: token.expiresOnTimestamp,
    };
    this.generationCount += 1;

    return {
      token: token.token,
      provider: 'azure',
      expiresAt: new Date(token.expiresOnTimestamp).toISOString(),
      cached: false,
      tokenPreview: this.maskToken(token.token),
    };
  }

  getDiagnostics(): DatabaseTokenDiagnostics {
    return {
      provider: 'azure',
      authMode: this.authMode,
      lastGeneratedAt: this.cached
        ? new Date(this.cached.generatedAtMs).toISOString()
        : undefined,
      expiresAt: this.cached ? new Date(this.cached.expiresAtMs).toISOString() : undefined,
      tokenPreview: this.cached ? this.maskToken(this.cached.token) : undefined,
      generationCount: this.generationCount,
    };
  }

  private maskToken(token: string): string {
    if (token.length <= 42) return '***';
    return `${token.slice(0, 38)}...${token.slice(-12)}`;
  }
}
