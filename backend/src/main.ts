import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { ConfigType } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '#src/app.module.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bufferLogs: true,
});
configureApp(app);
await app.listen(
  app.get<ConfigType<typeof appConfig>>(appConfig.KEY).port,
  '0.0.0.0',
);
