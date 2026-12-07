import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { AppConfig } from './config/env.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService<AppConfig, true>);
  const logger = new Logger('Bootstrap');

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

  const port = configService.get('port', { infer: true });
  const cloudProvider = configService.get('cloudProvider', { infer: true });
  const dbConfig = configService.get('database', { infer: true });

  await app.listen(port, '0.0.0.0');
  logger.log(
    `CloudVault Ops backend listening on :${port} | cloudProvider=${cloudProvider} | dbAuthMode=${dbConfig.authMode}`,
  );
}

bootstrap();
