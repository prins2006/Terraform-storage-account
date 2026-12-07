import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import type { AppConfig } from '../config/env.config';
import { PrismaService } from '../prisma/prisma.service';

export interface RecordAuditInput {
  action: string;
  resourceType: string;
  resourceId?: string;
  actorIdentity: string;
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppConfig, true>,
  ) {}

  async record(input: RecordAuditInput) {
    const cloudProvider = this.configService.get('cloudProvider', { infer: true });
    const dbAuthMode = this.configService.get('database', { infer: true }).authMode;

    return this.prisma.auditLog.create({
      data: {
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        actorIdentity: input.actorIdentity,
        cloudProvider,
        dbAuthMode,
        metadata: input.metadata,
      },
    });
  }

  async findRecent(limit = 50) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }
}
