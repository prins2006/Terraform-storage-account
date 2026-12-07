import { Logger, ValidationPipe, type Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { AppConfig } from './config/env.config';

export async function startService(rootModule: Type<unknown>, defaultPort: number) {
  const app = await NestFactory.create(rootModule);
  const configService = app.get(ConfigService<AppConfig, true>);
  const serviceName = configService.get('serviceName', { infer: true });
  const logger = new Logger(serviceName);

  app.enableShutdownHooks();

  const corsOrigin = configService.get('corsOrigin', { infer: true });
  app.enableCors({
    origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = parseInt(process.env.PORT || String(defaultPort), 10);
  const cloudProvider = configService.get('cloudProvider', { infer: true });
  const dbConfig = configService.get('database', { infer: true });

  await app.listen(port, '0.0.0.0');
  logger.log(
    `${serviceName} listening on :${port} | cloudProvider=${cloudProvider} | dbAuthMode=${dbConfig.authMode}`,
  );
}
