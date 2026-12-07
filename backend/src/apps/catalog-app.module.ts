import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CloudModule } from '../cloud/cloud.module';
import envConfig from '../config/env.config';
import { HealthModule } from '../health/health.module';
import { MediaModule } from '../media/media.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [envConfig],
    }),
    CloudModule,
    PrismaModule,
    AuditModule,
    AuthModule,
    HealthModule,
    CatalogModule,
    MediaModule,
  ],
})
export class CatalogAppModule {}
