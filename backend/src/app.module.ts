import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from './audit/audit.module';
import { CartModule } from './cart/cart.module';
import { CatalogModule } from './catalog/catalog.module';
import { CloudModule } from './cloud/cloud.module';
import envConfig from './config/env.config';
import { HealthModule } from './health/health.module';
import { MediaModule } from './media/media.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [envConfig],
    }),
    CloudModule,
    PrismaModule,
    AuditModule,
    HealthModule,
    CatalogModule,
    MediaModule,
    CartModule,
    OrdersModule,
  ],
})
export class AppModule {}
