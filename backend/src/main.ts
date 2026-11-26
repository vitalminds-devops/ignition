import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '#src/app.module.js';
import { configureApp } from '#src/configure-app.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bufferLogs: true,
});
configureApp(app);
await app.listen(3001, '0.0.0.0');
