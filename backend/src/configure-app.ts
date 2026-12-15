import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ConfigType } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { z } from 'zod';
import { createSchema } from 'zod-openapi';
import { ApiException } from '#src/common/api-error.js';
import { getRequestId, REQUEST_ID_HEADER } from '#src/common/request-id.js';
import { appConfig } from '#src/config/app-config.js';

export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);
  app.set('trust proxy', config.trustProxyHops);
  app.useLogger(app.get(Logger));
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = getRequestId(request.headers);
    request.headers[REQUEST_ID_HEADER] = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);
    next();
  });
  app.use(helmet());
  app.enableCors({
    origin: config.origin,
    credentials: true,
    exposedHeaders: ['X-Request-Id'],
  });
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { limit: '1mb' });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new ApiException(400, 'VALIDATION_FAILED', {
          message: 'Some fields are invalid.',
          details: issues.map(({ path, message }) => ({
            field:
              path
                ?.map((part) =>
                  String(typeof part === 'object' ? part.key : part),
                )
                .join('.') ?? '',
            message,
          })),
        }),
    }),
  );
  app.enableShutdownHooks();
  if (config.mode !== 'production') {
    const options = new DocumentBuilder()
      .setTitle('Ignition API')
      .setVersion('1.0.0')
      .build();
    SwaggerModule.setup('api/docs', app, () =>
      SwaggerModule.createDocument(app, options, {
        standardSchemaConverter: (schema) =>
          schema instanceof z.ZodType
            ? { schema: createSchema(schema).schema }
            : undefined,
      }),
    );
  }
}
