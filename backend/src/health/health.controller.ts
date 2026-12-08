import {
  Controller,
  Get,
  HttpStatus,
  Inject,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import {
  CLOUD_IDENTITY_PROVIDER,
  DB_IAM_AUTH_PROVIDER,
  OBJECT_STORAGE_PROVIDER,
} from '../cloud/cloud.constants';
import type {
  CloudIdentity,
  CloudIdentityProvider,
} from '../cloud/interfaces/cloud-identity.interface';
import type { DatabaseIamAuthProvider } from '../cloud/interfaces/database-iam-auth.interface';
import type { ObjectStorageProvider } from '../cloud/interfaces/object-storage.interface';
import type { AppConfig } from '../config/env.config';
import { PrismaService } from '../prisma/prisma.service';

@Controller()
export class HealthController {
  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(CLOUD_IDENTITY_PROVIDER)
    private readonly identityProvider: CloudIdentityProvider,
    @Inject(OBJECT_STORAGE_PROVIDER)
    private readonly storageProvider: ObjectStorageProvider,
    @Inject(DB_IAM_AUTH_PROVIDER)
    private readonly dbIamProvider: DatabaseIamAuthProvider,
  ) {}

  @Get('health/live')
  live() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  @Get('health/ready')
  async ready(@Res() res: Response) {
    const [db, storage] = await Promise.all([
      this.prisma.checkHealth(),
      this.storageProvider.checkHealth(),
    ]);

    const healthy = db.healthy && storage.healthy;
    return res.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE).json({
      status: healthy ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      checks: {
        database: db,
        storage,
      },
    });
  }

  @Get(['api/v1/diagnostics', 'api/v1/orders-diagnostics'])
  async diagnostics() {
    const cloudProvider = this.configService.get('cloudProvider', { infer: true });
    const dbConfig = this.configService.get('database', { infer: true });

    let identity: CloudIdentity | null = null;
    let identityError: string | null = null;

    try {
      identity = await this.identityProvider.getCallerIdentity();
    } catch (error) {
      identityError = error instanceof Error ? error.message : 'Failed to resolve cloud identity';
    }

    const [database, storage] = await Promise.all([
      this.prisma.checkHealth(),
      this.storageProvider.checkHealth(),
    ]);

    return {
      timestamp: new Date().toISOString(),
      app: {
        name: 'Kanso Supply (Cloud IAM Storefront)',
        serviceName: this.configService.get('serviceName', { infer: true }),
        nodeEnv: this.configService.get('nodeEnv', { infer: true }),
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
      },
      cloud: {
        activeProvider: cloudProvider,
        supportedProviders: [
          { id: 'aws', status: 'implemented', emulator: 'Official AWS Emulator (aws-emulator)' },
          { id: 'azure', status: 'plug-and-play-scaffold', emulator: 'LocalStack Azure / Azurite' },
          { id: 'gcp', status: 'plug-and-play-scaffold', emulator: 'fake-gcs-server / GCE Metadata' },
        ],
        identity,
        identityError,
      },
      database: {
        ...database,
        iamTokenDiagnostics:
          dbConfig.authMode === 'iam'
            ? this.dbIamProvider.getDiagnostics()
            : {
                provider: cloudProvider,
                authMode: 'password',
                generationCount: 0,
              },
      },
      storage,
    };
  }

  @Post(['api/v1/diagnostics/test-db-iam-token', 'api/v1/orders-diagnostics/test-db-iam-token'])
  async testDbIamToken() {
    const db = this.configService.get('database', { infer: true });
    const tokenInfo = await this.dbIamProvider.getAuthToken({
      host: db.host,
      port: db.port,
      user: db.user,
      database: db.name,
    });

    let actorIdentity = 'unknown';
    try {
      const id = await this.identityProvider.getCallerIdentity();
      actorIdentity = id.arnOrResourceId;
    } catch {
      // keep fallback
    }

    await this.auditService.record({
      action: 'DB_IAM_TOKEN_TESTED',
      resourceType: 'DatabaseAuth',
      actorIdentity,
      metadata: {
        provider: tokenInfo.provider,
        targetUser: db.user,
        targetHost: db.host,
        cached: tokenInfo.cached,
        expiresAt: tokenInfo.expiresAt,
      },
    });

    return {
      provider: tokenInfo.provider,
      targetHost: db.host,
      targetPort: db.port,
      targetUser: db.user,
      activeDbAuthMode: db.authMode,
      cached: tokenInfo.cached,
      expiresAt: tokenInfo.expiresAt,
      tokenPreview: tokenInfo.tokenPreview,
      note:
        db.authMode === 'iam'
          ? 'Live pool uses this signed IAM token automatically on every new PostgreSQL connection.'
          : 'DB_AUTH_MODE is currently "password"; this confirms IAM DB token signing already works with your active IAM role.',
    };
  }
}
