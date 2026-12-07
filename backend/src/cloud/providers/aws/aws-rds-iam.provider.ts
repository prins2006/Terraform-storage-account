import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Signer } from '@aws-sdk/rds-signer';
import type { AppConfig } from '../../../config/env.config';
import type {
  DatabaseAuthTokenInfo,
  DatabaseIamAuthProvider,
  DatabaseTokenDiagnostics,
  DatabaseTokenRequest,
} from '../../interfaces/database-iam-auth.interface';
import { AwsCredentialsFactory } from './aws-credentials.factory';

interface CachedToken {
  token: string;
  cacheKey: string;
  generatedAtMs: number;
  expiresAtMs: number;
}

@Injectable()
export class AwsRdsIamProvider implements DatabaseIamAuthProvider {
  readonly providerName = 'aws' as const;
  private readonly logger = new Logger(AwsRdsIamProvider.name);
  private cached: CachedToken | null = null;
  private generationCount = 0;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly credsFactory: AwsCredentialsFactory,
  ) {}

  async getAuthToken(req: DatabaseTokenRequest): Promise<DatabaseAuthTokenInfo> {
    const aws = this.credsFactory.getAwsConfig();
    const dbConfig = this.configService.get('database', { infer: true });
    const cacheTtlMs = Math.min(Math.max(dbConfig.iamTokenTtlSeconds, 60), 840) * 1000;
    const cacheKey = `${req.host}:${req.port}:${req.user}:${aws.region}`;
    const now = Date.now();

    if (
      this.cached &&
      this.cached.cacheKey === cacheKey &&
      this.cached.expiresAtMs - now > 30_000
    ) {
      return {
        token: this.cached.token,
        provider: 'aws',
        expiresAt: new Date(this.cached.expiresAtMs).toISOString(),
        cached: true,
        tokenPreview: this.maskToken(this.cached.token),
      };
    }

    const signer = new Signer({
      hostname: req.host,
      port: req.port,
      username: req.user,
      region: aws.region,
      credentials: this.credsFactory.getCredentialProvider(),
    });

    const token = await signer.getAuthToken();
    const expiresAtMs = now + cacheTtlMs;

    this.cached = {
      token,
      cacheKey,
      generatedAtMs: now,
      expiresAtMs,
    };
    this.generationCount += 1;

    this.logger.log(
      `Generated RDS IAM auth token #${this.generationCount} for ${req.user}@${req.host}:${req.port} (expires ${new Date(expiresAtMs).toISOString()})`,
    );

    return {
      token,
      provider: 'aws',
      expiresAt: new Date(expiresAtMs).toISOString(),
      cached: false,
      tokenPreview: this.maskToken(token),
    };
  }

  getDiagnostics(): DatabaseTokenDiagnostics {
    const dbConfig = this.configService.get('database', { infer: true });
    return {
      provider: 'aws',
      authMode: dbConfig.authMode,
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
