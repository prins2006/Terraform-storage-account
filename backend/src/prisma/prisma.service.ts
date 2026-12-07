import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool, type PoolConfig } from 'pg';
import { DB_IAM_AUTH_PROVIDER } from '../cloud/cloud.constants';
import type { DatabaseIamAuthProvider } from '../cloud/interfaces/database-iam-auth.interface';
import type { AppConfig } from '../config/env.config';

export interface DatabaseHealthStatus {
  healthy: boolean;
  authMode: 'password' | 'iam';
  host: string;
  port: number;
  database: string;
  user: string;
  sslMode: string;
  latencyMs?: number;
  iamTokenDiagnostics?: ReturnType<DatabaseIamAuthProvider['getDiagnostics']>;
  error?: string;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    @Inject(DB_IAM_AUTH_PROVIDER)
    private readonly dbIamAuthProvider: DatabaseIamAuthProvider,
  ) {
    const db = configService.get('database', { infer: true });

    const sslOption: PoolConfig['ssl'] =
      db.sslMode === 'require'
        ? { rejectUnauthorized: true }
        : db.sslMode === 'no-verify'
          ? { rejectUnauthorized: false }
          : false;

    const poolConfig: PoolConfig = {
      host: db.host,
      port: db.port,
      database: db.name,
      user: db.user,
      ssl: sslOption,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      password:
        db.authMode === 'iam'
          ? async () => {
              const info = await dbIamAuthProvider.getAuthToken({
                host: db.host,
                port: db.port,
                user: db.user,
                database: db.name,
              });
              return info.token;
            }
          : db.password,
    };

    const pool = new Pool(poolConfig);
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    const db = this.configService.get('database', { infer: true });
    this.logger.log(
      `Connecting to PostgreSQL at ${db.host}:${db.port}/${db.name} as "${db.user}" (authMode=${db.authMode}, ssl=${db.sslMode})`,
    );
    if (db.authMode === 'iam') {
      // Pre-warm and verify IAM DB token signing at startup so invalid IAM permissions fail fast
      await this.dbIamAuthProvider.getAuthToken({
        host: db.host,
        port: db.port,
        user: db.user,
        database: db.name,
      });
    }
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }

  async checkHealth(): Promise<DatabaseHealthStatus> {
    const db = this.configService.get('database', { infer: true });
    const start = Date.now();
    try {
      await this.$queryRaw`SELECT 1`;
      return {
        healthy: true,
        authMode: db.authMode,
        host: db.host,
        port: db.port,
        database: db.name,
        user: db.user,
        sslMode: db.sslMode,
        latencyMs: Date.now() - start,
        iamTokenDiagnostics:
          db.authMode === 'iam' ? this.dbIamAuthProvider.getDiagnostics() : undefined,
      };
    } catch (error) {
      return {
        healthy: false,
        authMode: db.authMode,
        host: db.host,
        port: db.port,
        database: db.name,
        user: db.user,
        sslMode: db.sslMode,
        latencyMs: Date.now() - start,
        iamTokenDiagnostics:
          db.authMode === 'iam' ? this.dbIamAuthProvider.getDiagnostics() : undefined,
        error: error instanceof Error ? error.message : 'Unknown database error',
      };
    }
  }
}
