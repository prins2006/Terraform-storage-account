import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { CartModule } from '../cart/cart.module';
import { CloudModule } from '../cloud/cloud.module';
import envConfig from '../config/env.config';
import { HealthModule } from '../health/health.module';
import { OrdersModule } from '../orders/orders.module';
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
    CartModule,
    OrdersModule,
  ],
})
export class OrdersAppModule {}
