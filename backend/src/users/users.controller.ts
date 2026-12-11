import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { idSchema } from '#src/common/schemas.js';
import type { Paginated } from '#src/common/schemas.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserSchema,
} from './users.schemas.js';
import type {
  CreateUserInput,
  ListUsersQuery,
  ResetPasswordInput,
  UpdateUserInput,
} from './users.schemas.js';
import { UsersService } from './users.service.js';
import type { UserView } from './users.service.js';

@ApiTags('Users')
@Can('manage', 'User')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(
    @Query({ schema: listUsersQuerySchema }) query: ListUsersQuery,
  ): Promise<Paginated<UserView>> {
    return this.users.list(query);
  }

  @Get(':userId')
  get(
    @Param('userId', { schema: idSchema }) userId: string,
  ): Promise<UserView> {
    return this.users.get(userId);
  }

  @Post()
  @Audit('user.created')
  create(
    @Body({ schema: createUserSchema }) input: CreateUserInput,
  ): Promise<AuditedResult<UserView>> {
    return this.users.create(input);
  }

  @Patch(':userId')
  @Audit('user.updated')
  update(
    @Param('userId', { schema: idSchema }) userId: string,
    @Body({ schema: updateUserSchema }) input: UpdateUserInput,
  ): Promise<AuditedResult<UserView>> {
    return this.users.update(userId, input);
  }

  @Post(':userId/activate')
  @HttpCode(200)
  @Audit('user.activated')
  activate(
    @Param('userId', { schema: idSchema }) userId: string,
  ): Promise<AuditedResult<UserView>> {
    return this.users.activate(userId);
  }

  @Post(':userId/deactivate')
  @HttpCode(200)
  @Audit('user.deactivated')
  deactivate(
    @Param('userId', { schema: idSchema }) userId: string,
  ): Promise<AuditedResult<UserView>> {
    return this.users.deactivate(userId);
  }

  @Post(':userId/reset-password')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  @Audit('user.password_reset')
  resetPassword(
    @Param('userId', { schema: idSchema }) userId: string,
    @Body({ schema: resetPasswordSchema }) input: ResetPasswordInput,
  ): Promise<AuditedResult<void>> {
    return this.users.resetPassword(userId, input);
  }
}
