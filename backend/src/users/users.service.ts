import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { argon2id, hash } from 'argon2';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { getNewPasswordSchema } from '#src/auth/password.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import { SessionsService } from '#src/auth/sessions.service.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import type { Paginated } from '#src/common/schemas.js';
import { LookupsService } from '#src/lookups/lookups.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import type { UserRole } from '#src/generated/prisma/enums.js';
import type {
  CreateUserInput,
  ListUsersQuery,
  ResetPasswordInput,
  UpdateUserInput,
} from './users.schemas.js';

const userSelect = {
  id: true,
  username: true,
  firstName: true,
  middleName: true,
  lastName: true,
  jobTitle: true,
  email: true,
  department: { select: { id: true, name: true } },
  role: true,
  isActive: true,
  canApproveJobOrders: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

type UserRecord = Prisma.UserGetPayload<{ select: typeof userSelect }>;
export type UserView = UserRecord & { driver: null };

@Injectable()
export class UsersService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
    private readonly lookups: LookupsService,
  ) {}

  async list(query: ListUsersQuery): Promise<Paginated<UserView>> {
    const { page, pageSize, sort, q, role, isActive, canApproveJobOrders } =
      query;
    const where: Prisma.UserWhereInput = {
      AND: [
        this.userScope(),
        {
          role,
          isActive,
          canApproveJobOrders,
          OR: q ? searchNames(q) : undefined,
        },
      ],
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] = sort
      .split(',')
      .map((pair) => {
        const [field, direction] = pair.split(':');
        return { [field]: direction };
      });
    orderBy.push({ id: 'asc' });
    const [records, totalItems] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy,
        select: userSelect,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: records.map(toUserView),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(userId: string): Promise<UserView> {
    const record = await this.prisma.user.findFirst({
      where: { AND: [this.userScope(), { id: userId }] },
      select: userSelect,
    });
    if (!record) throw new NotFoundException();
    return toUserView(record);
  }

  async create(input: CreateUserInput): Promise<AuditedResult<UserView>> {
    const tx = this.audit.getTransaction();
    const { temporaryPassword, driverId: _driverId, ...fields } = input;
    const canApproveJobOrders = resolveApproval(
      fields.role,
      fields.canApproveJobOrders,
    );
    assertNoNewDriverRole(fields.role);
    await this.checkDepartment(tx, fields.departmentId);
    await assertEmailFree(tx, fields.email);
    const passwordHash = await hash(temporaryPassword, { type: argon2id });
    const record = await saveUsername(() =>
      tx.user.create({
        data: {
          ...fields,
          canApproveJobOrders,
          passwordHash,
          isActive: true,
          mustChangePassword: true,
        },
        select: userSelect,
      }),
    );
    return this.auditedUser(record);
  }

  async update(
    userId: string,
    input: UpdateUserInput,
  ): Promise<AuditedResult<UserView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, userId);
    const { driverId: _driverId, ...fields } = input;
    const role = fields.role ?? before.role;
    const canApproveJobOrders = resolveApproval(
      role,
      fields.canApproveJobOrders,
      before.canApproveJobOrders,
    );
    if (before.role !== 'DRIVER') assertNoNewDriverRole(fields.role);
    await ensureActiveAdminRemains(tx, before, role, before.isActive);
    await this.checkDepartment(tx, fields.departmentId, before.department?.id);
    await assertEmailFree(tx, fields.email, userId);
    const after = await saveUsername(() =>
      tx.user.update({
        where: { id: userId },
        data: { ...fields, canApproveJobOrders },
        select: userSelect,
      }),
    );
    return this.auditedUser(after, before);
  }

  activate(userId: string): Promise<AuditedResult<UserView>> {
    return this.setActive(userId, true);
  }

  deactivate(userId: string): Promise<AuditedResult<UserView>> {
    return this.setActive(userId, false);
  }

  async resetPassword(
    userId: string,
    input: ResetPasswordInput,
  ): Promise<AuditedResult<void>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, userId);
    const password = getNewPasswordSchema(before.username).safeParse(
      input.temporaryPassword,
    );
    if (!password.success) {
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Some fields are invalid.',
        details: password.error.issues.map(({ message }) => ({
          field: 'temporaryPassword',
          message,
        })),
      });
    }
    const passwordHash = await hash(password.data, { type: argon2id });
    const after = await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: true },
      select: userSelect,
    });
    await this.sessions.revokeUserSessions(tx, userId);
    return { value: undefined, audit: this.auditedUser(after, before).audit };
  }

  private async setActive(
    userId: string,
    isActive: boolean,
  ): Promise<AuditedResult<UserView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, userId);
    if (before.isActive === isActive) return this.auditedUser(before, before);
    await ensureActiveAdminRemains(tx, before, before.role, isActive);
    const after = await tx.user.update({
      where: { id: userId },
      data: { isActive },
      select: userSelect,
    });
    if (!isActive) await this.sessions.revokeUserSessions(tx, userId);
    return this.auditedUser(after, before);
  }

  private async loadForChange(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<UserRecord> {
    // Serialize changes before reading roles, status, or the active Admin count.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('vms.users.admin-mutation'))`;
    // Auth writes share the row lock so the audit snapshot starts after they commit.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
    const record = await tx.user.findFirst({
      where: { AND: [this.userScope(), { id }] },
      select: userSelect,
    });
    if (!record) throw new NotFoundException();
    ForbiddenError.from(
      this.cls.get<AppAbility>(REQUEST_ABILITY),
    ).throwUnlessCan('manage', subject('User', record));
    return record;
  }

  private checkDepartment(
    tx: Prisma.TransactionClient,
    departmentId?: string | null,
    currentId?: string,
  ): Promise<void> {
    return this.lookups.assertReferences(tx, [
      {
        field: 'departmentId',
        type: 'DEPARTMENT',
        id: departmentId,
        currentId,
      },
    ]);
  }

  private auditedUser(
    after: UserRecord,
    before?: UserRecord,
  ): AuditedResult<UserView> {
    return {
      value: toUserView(after),
      audit: {
        entityType: 'User',
        entityId: after.id,
        actorId: this.cls.get<AuthSession>(REQUEST_SESSION).user.id,
        before,
        after,
      },
    };
  }

  private userScope(): Prisma.UserWhereInput {
    return accessibleBy(
      this.cls.get<AppAbility>(REQUEST_ABILITY),
      'manage',
    ).ofType('User');
  }
}

function searchNames(q: string): Prisma.UserWhereInput[] {
  const contains = q.replace(/[\\%_]/g, '\\$&');
  const match = { contains, mode: 'insensitive' as const };
  return [
    { username: match },
    { firstName: match },
    { middleName: match },
    { lastName: match },
  ];
}

function toUserView(record: UserRecord): UserView {
  return { ...record, driver: null };
}

// shortcut: Driver users need a linked driver record (AC-03.3), and linking comes in T-4.1; until then the role can't be given.
function assertNoNewDriverRole(role?: UserRole): void {
  if (role !== 'DRIVER') return;
  throw new ApiException(422, 'DRIVER_LINK_REQUIRED', {
    message: 'Driver accounts can be created once driver linking is available.',
  });
}

function resolveApproval(
  role: UserRole,
  requested?: boolean,
  current = false,
): boolean {
  if (role !== 'DRIVER') return requested ?? current;
  if (requested) {
    throw new ApiException(422, 'APPROVER_NOT_ALLOWED_FOR_DRIVER', {
      message: "Drivers can't have the approval permission.",
    });
  }
  return false;
}

/** Reminder digests go to this address (AC-13.2), so two accounts can't share it. */
async function assertEmailFree(
  tx: Prisma.TransactionClient,
  email?: string | null,
  exceptId?: string,
): Promise<void> {
  if (!email) return;
  const taken = await tx.user.findFirst({
    where: { email, id: exceptId ? { not: exceptId } : undefined },
    select: { id: true },
  });
  if (!taken) return;
  const message = 'Email already used by another account';
  throw new ApiException(409, 'CONFLICT', {
    message,
    details: [{ field: 'email', message }],
  });
}

async function ensureActiveAdminRemains(
  tx: Prisma.TransactionClient,
  before: UserRecord,
  role: UserRole,
  isActive: boolean,
): Promise<void> {
  if (
    !before.isActive ||
    before.role !== 'ADMIN' ||
    (isActive && role === 'ADMIN')
  )
    return;
  const otherAdmin = await tx.user.findFirst({
    where: { role: 'ADMIN', isActive: true, id: { not: before.id } },
    select: { id: true },
  });
  if (!otherAdmin) {
    throw new ApiException(422, 'LAST_ADMIN', {
      message: "Can't deactivate or demote the last active Admin.",
    });
  }
}

async function saveUsername(
  write: () => Promise<UserRecord>,
): Promise<UserRecord> {
  try {
    return await write();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ApiException(409, 'CONFLICT', {
        message: 'Username already taken',
      });
    }
    throw error;
  }
}
