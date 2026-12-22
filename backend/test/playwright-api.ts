import 'reflect-metadata';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ConfigType } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from '#src/app.module.js';
import { CLOCK } from '#src/common/clock.js';
import { appConfig } from '#src/config/app-config.js';
import { configureApp } from '#src/configure-app.js';

const database = URL.parse(process.env.DATABASE_URL ?? '');
if (
  !database ||
  !['127.0.0.1', 'localhost'].includes(database.hostname) ||
  !['/ignition_test', '/ignition_browser_closure'].includes(database.pathname)
) {
  throw new Error(
    'The Playwright API requires its isolated loopback database.',
  );
}

const washRequestTime = new AsyncLocalStorage<number>();
const module = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(CLOCK)
  .useValue(() => new Date(washRequestTime.getStore() ?? Date.now()))
  .compile();

const app = module.createNestApplication<NestExpressApplication>({
  bufferLogs: true,
});
app.use((request: Request, response: Response, next: NextFunction): void => {
  const value = request.get('X-Ignition-Test-Wash-Clock');
  if (
    request.method !== 'POST' ||
    request.path !== '/api/v1/car-washes' ||
    !value
  ) {
    next();
    return;
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    response.sendStatus(400);
    return;
  }
  response.setHeader(
    'X-Ignition-Test-Wash-Clock',
    new Date(time).toISOString(),
  );
  washRequestTime.run(time, next);
});
configureApp(app);
await app.listen(
  app.get<ConfigType<typeof appConfig>>(appConfig.KEY).port,
  '127.0.0.1',
);
