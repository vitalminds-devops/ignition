import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Injectable,
  Param,
  PayloadTooLargeException,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { ClsService } from 'nestjs-cls';
import { catchError } from 'rxjs';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { AnyUser, Can, REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { RawResponse } from '#src/common/route-metadata.js';
import type { FileCategory } from '#src/generated/prisma/client.js';
import { fileTooLarge, MAX_UPLOAD_BYTES } from './file-content.js';
import { fileParams, uploadBody } from './files.schemas.js';
import { FilesService } from './files.service.js';

@Injectable()
class UploadLimitInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      catchError((error: unknown) => {
        throw error instanceof PayloadTooLargeException
          ? fileTooLarge()
          : error;
      }),
    );
  }
}

@ApiTags('Files')
@Controller('files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    private readonly cls: ClsService,
  ) {}

  @Post()
  @Can('create', 'File')
  @UseInterceptors(
    UploadLimitInterceptor,
    FileInterceptor('file', {
      limits: {
        files: 1,
        fields: 1,
        fieldSize: 128,
        fileSize: MAX_UPLOAD_BYTES + 1,
      },
    }),
  )
  upload(
    @Body({ schema: uploadBody }) { category }: { category: FileCategory },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException();
    return this.files.upload(
      category,
      file,
      this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
      this.cls.get<AppAbility>(REQUEST_ABILITY),
    );
  }

  @Get(':fileId')
  @AnyUser()
  @RawResponse()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  download(@Param({ schema: fileParams }) { fileId }: { fileId: string }) {
    return this.files.download(
      fileId,
      false,
      this.cls.get<AppAbility>(REQUEST_ABILITY),
    );
  }

  @Get(':fileId/thumbnail')
  @AnyUser()
  @RawResponse()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  thumbnail(@Param({ schema: fileParams }) { fileId }: { fileId: string }) {
    return this.files.download(
      fileId,
      true,
      this.cls.get<AppAbility>(REQUEST_ABILITY),
    );
  }

  @Get(':fileId/preview')
  @AnyUser()
  @RawResponse()
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  preview(@Param({ schema: fileParams }) { fileId }: { fileId: string }) {
    return this.files.download(
      fileId,
      false,
      this.cls.get<AppAbility>(REQUEST_ABILITY),
      true,
    );
  }
}
