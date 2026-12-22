import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import type { Clock } from '#src/common/clock.js';
import { invalidField } from '#src/common/field-error.js';
import { findPage } from '#src/common/pagination.js';
import type { Paginated } from '#src/common/schemas.js';
import { fromDay, toDay } from '#src/compliance/compliance-view.js';
import { FilesService } from '#src/files/files.service.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { Prisma } from '#src/generated/prisma/client.js';
import { recalculateCurrentLicense } from './current-license.js';
import {
  driverLicenseSelect,
  toDriverLicenseSnapshot,
  toDriverLicenseView,
} from './driver-license-view.js';
import type {
  DriverLicenseRecord,
  DriverLicenseView,
} from './driver-license-view.js';
import { CURRENT_LICENSE_ORDER } from './driver-view.js';
import type {
  CreateDriverLicenseInput,
  UpdateDriverLicenseInput,
  VoidDriverLicenseInput,
} from './drivers.schemas.js';
import { attachLicenseImages, LICENSE_AUDIT_ENTITY } from './license-images.js';

type Tx = Prisma.TransactionClient;

interface LockedDriver {
  isActive: boolean;
  licenseIssuedOn: Date | null;
  licenseExpiresOn: Date;
}

/** US-47: license entries, the renewal history behind the current license (BR-41). */
@Injectable()
export class DriverLicensesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
  ) {}

  async list(
    driverId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<Paginated<DriverLicenseView>> {
    this.assertCanReadImages();
    await this.findDriver(this.prisma, driverId);
    const where = { driverId };
    const [records, totalItems, currentId] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.driverLicense.findMany({
          where,
          orderBy: CURRENT_LICENSE_ORDER,
          select: driverLicenseSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.driverLicense.count({ where }),
      this.currentId(this.prisma, driverId),
    ]);
    return {
      items: records.map((record) => toDriverLicenseView(record, currentId)),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  /** AC-47.1, AC-47.2: a renewal must expire after the current license. */
  async create(
    driverId: string,
    input: CreateDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    const tx = this.audit.getTransaction();
    const driver = await this.lockDriver(tx, driverId);
    if (!driver.isActive) {
      throw new ApiException(422, 'DRIVER_INACTIVE', {
        message: "An inactive driver's license can't be renewed.",
      });
    }
    const currentExpiry = toDay(driver.licenseExpiresOn);
    if (input.expiresOn <= currentExpiry) {
      const message = `The expiry date must be after the current license's expiry, ${currentExpiry}.`;
      throw new ApiException(422, 'LICENSE_NOT_LATER', {
        message,
        details: [{ field: 'expiresOn', message }],
      });
    }
    assertAfterIssue(driver, input.expiresOn);
    await this.attach(tx, input);
    const after = await tx.driverLicense.create({
      data: {
        driverId,
        expiresOn: fromDay(input.expiresOn),
        frontFileId: input.frontFileId,
        backFileId: input.backFileId,
        createdById: this.userId(),
      },
      select: driverLicenseSelect,
    });
    return this.audited(tx, after);
  }

  /** AC-47.4: corrections keep the replaced image (it stays referenced through the audit log). */
  async update(
    licenseId: string,
    input: UpdateDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    const tx = this.audit.getTransaction();
    const { before, driver } = await this.loadActive(tx, licenseId);
    if (input.expiresOn) assertAfterIssue(driver, input.expiresOn);
    await this.attach(tx, input, before);
    const after = await tx.driverLicense.update({
      where: { id: licenseId },
      data: {
        expiresOn: input.expiresOn && fromDay(input.expiresOn),
        frontFileId: input.frontFileId,
        backFileId: input.backFileId,
      },
      select: driverLicenseSelect,
    });
    return this.audited(tx, after, before);
  }

  /** AC-47.4, BR-41: voided entries stay listed; the last counting one can't go. */
  async void(
    licenseId: string,
    { reason }: VoidDriverLicenseInput,
  ): Promise<AuditedResult<DriverLicenseView>> {
    const tx = this.audit.getTransaction();
    const { before } = await this.loadActive(tx, licenseId);
    const others = await tx.driverLicense.count({
      where: {
        driverId: before.driverId,
        voidedAt: null,
        id: { not: licenseId },
      },
    });
    if (others === 0) {
      throw new ApiException(422, 'LAST_LICENSE', {
        message: "A driver needs at least one license that isn't voided.",
      });
    }
    const after = await tx.driverLicense.update({
      where: { id: licenseId },
      data: {
        voidReason: reason,
        voidedAt: this.clock(),
        voidedById: this.userId(),
      },
      select: driverLicenseSelect,
    });
    return this.audited(tx, after, before);
  }

  private attach(
    tx: Tx,
    input: UpdateDriverLicenseInput,
    current?: DriverLicenseRecord,
  ): Promise<void> {
    return attachLicenseImages(this.files, tx, {
      front: input.frontFileId,
      back: input.backFileId,
      backField: 'backFileId',
      uploaderId: this.userId(),
      current,
    });
  }

  /** Locks the entry's driver, then refuses voided entries. */
  private async loadActive(
    tx: Tx,
    licenseId: string,
  ): Promise<{ before: DriverLicenseRecord; driver: LockedDriver }> {
    const found = await tx.driverLicense.findUnique({
      where: { id: licenseId },
      select: { driverId: true },
    });
    if (!found) throw new NotFoundException();
    const driver = await this.lockDriver(tx, found.driverId);
    const before = await tx.driverLicense.findUniqueOrThrow({
      where: { id: licenseId },
      select: driverLicenseSelect,
    });
    if (before.voidedAt) {
      throw new ApiException(422, 'LICENSE_VOIDED', {
        message: "A voided license can't be changed.",
      });
    }
    return { before, driver };
  }

  private async lockDriver(tx: Tx, driverId: string): Promise<LockedDriver> {
    await tx.$queryRaw`SELECT id FROM drivers WHERE id = ${driverId}::uuid FOR UPDATE`;
    const driver = await this.findDriver(tx, driverId);
    if (driver.anonymizedAt) {
      throw new ApiException(422, 'DRIVER_ANONYMIZED', {
        message: "An anonymized driver's licenses can't be changed.",
      });
    }
    return driver;
  }

  private async findDriver(client: Tx, driverId: string) {
    const driver = await client.driver.findFirst({
      where: {
        AND: [
          accessibleBy(this.ability(), 'read').ofType('Driver'),
          { id: driverId },
        ],
      },
      select: {
        isActive: true,
        anonymizedAt: true,
        licenseIssuedOn: true,
        licenseExpiresOn: true,
      },
    });
    if (!driver) throw new NotFoundException();
    return driver;
  }

  private async currentId(
    client: Tx,
    driverId: string,
  ): Promise<string | undefined> {
    const current = await client.driverLicense.findFirst({
      where: { driverId, voidedAt: null },
      orderBy: CURRENT_LICENSE_ORDER,
      select: { id: true },
    });
    return current?.id;
  }

  private async audited(
    tx: Tx,
    after: DriverLicenseRecord,
    before?: DriverLicenseRecord,
  ): Promise<AuditedResult<DriverLicenseView>> {
    await recalculateCurrentLicense(tx, after.driverId);
    return {
      value: toDriverLicenseView(
        after,
        await this.currentId(tx, after.driverId),
      ),
      audit: {
        entityType: LICENSE_AUDIT_ENTITY,
        entityId: after.id,
        actorId: this.userId(),
        before: before && toDriverLicenseSnapshot(before),
        after: toDriverLicenseSnapshot(after),
      },
    };
  }

  /** AC-25.4: entries carry the images, so only roles that can read them see the list. */
  private assertCanReadImages(): void {
    const ability = this.ability();
    if (
      !ability.can('read', 'Driver', 'licenseFront') ||
      !ability.can('read', 'Driver', 'licenseBack')
    )
      throw new ForbiddenException();
  }

  private userId(): string {
    return this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

/** AC-25.3: an entry's expiry comes after the driver's issue date. */
function assertAfterIssue(driver: LockedDriver, expiresOn: string): void {
  if (!driver.licenseIssuedOn || expiresOn > toDay(driver.licenseIssuedOn))
    return;
  throw invalidField(
    'expiresOn',
    'The expiry date must be after the issue date.',
  );
}
