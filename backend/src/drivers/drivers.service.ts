import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService, formatPersonName } from '#src/audit/audit.service.js';
import type { HistoryEntry } from '#src/audit/history.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import { SessionsService } from '#src/auth/sessions.service.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { CLOCK } from '#src/common/clock.js';
import { assertDayAtMost, invalidField } from '#src/common/field-error.js';
import type { Clock } from '#src/common/clock.js';
import type { Paginated } from '#src/common/schemas.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { fromDay, toDay } from '#src/compliance/compliance-view.js';
import { FilesService } from '#src/files/files.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { assertLookupReferences } from '#src/lookups/lookup-references.js';
import type { ReminderItem } from '#src/reminders/reminder-digest.js';
import { SettingsService } from '#src/settings/settings.service.js';
import {
  driverListOrder,
  driverListWhere,
  dueLicenseWhere,
} from './driver-list.js';
import {
  daysUntil,
  latestBirthdate,
  licenseStatus,
  toLicenseKey,
} from './driver-rules.js';
import { checkedKey, LICENSE_KEY_LIMIT } from '#src/common/normalized-key.js';
import { DriverDeactivationRegistry } from './driver-deactivation.registry.js';
import { attachLicenseImages, releaseLicenseImages } from './license-images.js';
import { driverSelect, toDriverSnapshot, toDriverView } from './driver-view.js';
import type {
  DriverRecord,
  DriverView,
  LicenseContext,
} from './driver-view.js';
import type {
  CreateDriverInput,
  ListDriversQuery,
  UpdateDriverInput,
} from './drivers.schemas.js';

type Tx = Prisma.TransactionClient;

const ANONYMIZED_NAME = 'Anonymized';
const ANONYMIZED_BIRTHDATE = '1900-01-01';
const ANONYMIZED_CONTACT = '+639000000000';
const ANONYMIZED_LICENSE = 'ANONYMIZED';

@Injectable()
export class DriversService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly sessions: SessionsService,
    private readonly settings: SettingsService,
    private readonly deactivation: DriverDeactivationRegistry,
  ) {}

  async list(query: ListDriversQuery): Promise<Paginated<DriverView>> {
    const { page, pageSize } = query;
    const context = await this.licenseContext(this.prisma);
    const canSearchLicense = this.ability().can(
      'read',
      'Driver',
      'licenseNumber',
    );
    const where = {
      AND: [
        this.readScope(),
        driverListWhere(query, context, canSearchLicense),
      ],
    };
    const [records, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.driver.findMany({
          where,
          orderBy: driverListOrder(query.sort),
          select: driverSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.driver.count({ where }),
    ]);
    return {
      items: records.map((record) =>
        toDriverView(record, this.ability(), context),
      ),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(driverId: string): Promise<DriverView> {
    const record = await this.findReadable(this.prisma, driverId);
    return this.toView(record, this.prisma);
  }

  async history(
    driverId: string,
    query: { page: number; pageSize: number },
  ): Promise<Paginated<HistoryEntry>> {
    await this.findReadable(this.prisma, driverId);
    return this.audit.listHistory('Driver', driverId, query);
  }

  async create(input: CreateDriverInput): Promise<AuditedResult<DriverView>> {
    const tx = this.audit.getTransaction();
    this.assertBirthdate(input.birthdate);
    this.assertIssueDate(input.licenseIssuedOn, input.birthdate);
    const licenseKey = checkedKey(
      toLicenseKey(input.licenseNumber),
      'licenseNumber',
      LICENSE_KEY_LIMIT,
    );
    await assertLicenseFree(tx, licenseKey);
    await this.assertPartner(tx, input.partnerId);
    const { licenseFrontFileId, licenseBackFileId, ...fields } = input;
    await attachLicenseImages(this.files, tx, {
      front: licenseFrontFileId,
      back: licenseBackFileId,
      backField: 'licenseBackFileId',
      uploaderId: this.userId(),
    });
    const licenseExpiresOn = fromDay(input.licenseExpiresOn);
    const record = await saveLicense(() =>
      tx.driver.create({
        data: {
          ...fields,
          birthdate: fromDay(input.birthdate),
          licenseIssuedOn: input.licenseIssuedOn
            ? fromDay(input.licenseIssuedOn)
            : null,
          licenseExpiresOn,
          licenseKey,
          // AC-25.1: the form's expiry and images are the first license entry.
          licenses: {
            create: {
              expiresOn: licenseExpiresOn,
              frontFileId: licenseFrontFileId,
              backFileId: licenseBackFileId,
              createdById: this.userId(),
            },
          },
        },
        select: driverSelect,
      }),
    );
    return this.audited(tx, record);
  }

  async update(
    driverId: string,
    input: UpdateDriverInput,
  ): Promise<AuditedResult<DriverView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, driverId);
    const birthdate = input.birthdate ?? toDay(before.birthdate);
    const storedIssue = before.licenseIssuedOn && toDay(before.licenseIssuedOn);
    const issuedOn =
      input.licenseIssuedOn === undefined ? storedIssue : input.licenseIssuedOn;
    const isBirthdateChanged = birthdate !== toDay(before.birthdate);
    if (isBirthdateChanged) this.assertBirthdate(birthdate);
    assertLicenseDates(before, input);
    if (issuedOn !== storedIssue) this.assertIssueDate(issuedOn, birthdate);
    else if (isBirthdateChanged && issuedOn && issuedOn <= birthdate)
      throw invalidField(
        'birthdate',
        'The birthdate must be before the license issue date.',
      );
    const licenseKey =
      input.licenseNumber === undefined ||
      input.licenseNumber === before.licenseNumber
        ? undefined
        : checkedKey(
            toLicenseKey(input.licenseNumber),
            'licenseNumber',
            LICENSE_KEY_LIMIT,
          );
    if (licenseKey) await assertLicenseFree(tx, licenseKey, driverId);
    await this.assertPartner(tx, input.partnerId, before.partner?.id);
    const after = await saveLicense(() =>
      tx.driver.update({
        where: { id: driverId },
        data: { ...withDates(input), licenseKey },
        select: driverSelect,
      }),
    );
    return this.audited(tx, after, before);
  }

  /** AC-25.5: the linked user is signed out and can't sign in while the driver is inactive. */
  async deactivate(driverId: string): Promise<AuditedResult<DriverView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, driverId);
    await this.deactivation.run(driverId, this.userId(), tx);
    const after = await tx.driver.update({
      where: { id: driverId },
      data: { isActive: false },
      select: driverSelect,
    });
    if (after.user) await this.sessions.revokeUserSessions(tx, after.user.id);
    return this.audited(tx, after, before);
  }

  private assertBirthdate(birthdate: string): void {
    if (birthdate > latestBirthdate(manilaDate(this.clock())))
      throw invalidField(
        'birthdate',
        'The driver must be at least 18 years old.',
      );
  }

  /** BR-44: a license is issued after birth and not in the future. */
  private assertIssueDate(
    issuedOn: string | null | undefined,
    birthdate: string,
  ): void {
    if (!issuedOn) return;
    assertDayAtMost(issuedOn, manilaDate(this.clock()), 'licenseIssuedOn');
    if (issuedOn <= birthdate)
      throw invalidField(
        'licenseIssuedOn',
        'The issue date must be after the birthdate.',
      );
  }

  async activate(driverId: string): Promise<AuditedResult<DriverView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, driverId);
    if (before.anonymizedAt) {
      throw new ApiException(422, 'DRIVER_ANONYMIZED', {
        message: "An anonymized driver can't be reactivated.",
      });
    }
    const after = await tx.driver.update({
      where: { id: driverId },
      data: { isActive: true },
      select: driverSelect,
    });
    return this.audited(tx, after, before);
  }

  /** NFR-08: replaces personal data with placeholders and deletes the license images. */
  async anonymize(driverId: string): Promise<AuditedResult<DriverView>> {
    const tx = this.audit.getTransaction();
    const before = await this.loadForChange(tx, driverId);
    if (before.isActive) {
      throw new ApiException(422, 'DRIVER_ACTIVE', {
        message: 'Only inactive drivers can be anonymized.',
      });
    }
    // Detach first so the returned driver no longer shows the deleted images.
    const releasedFileIds = await releaseLicenseImages(tx, driverId);
    const after = await tx.driver.update({
      where: { id: driverId },
      data: {
        firstName: ANONYMIZED_NAME,
        middleName: null,
        lastName: ANONYMIZED_NAME,
        birthdate: fromDay(ANONYMIZED_BIRTHDATE),
        contactNumber: ANONYMIZED_CONTACT,
        licenseNumber: ANONYMIZED_LICENSE,
        licenseKey: `ANON-${driverId}`,
        anonymizedAt: this.clock(),
      },
      select: driverSelect,
    });
    for (const fileId of releasedFileIds) await this.files.delete(tx, fileId);
    // No "before": the audit entry must not keep what was just removed.
    return this.audited(tx, after);
  }

  /**
   * Locks a driver the user can see for an assignment change in `tx`; null
   * when there is none.
   */
  async lockForAssignment(
    tx: Tx,
    driverId: string,
  ): Promise<DriverView | null> {
    await tx.$queryRaw`SELECT id FROM drivers WHERE id = ${driverId}::uuid FOR UPDATE`;
    const record = await tx.driver.findFirst({
      where: { AND: [this.readScope(), { id: driverId }] },
      select: driverSelect,
    });
    return record && this.toView(record, tx);
  }

  /** License reminders for the digest, the header count, and `/reminders` (BR-12). */
  async dueLicenses(): Promise<ReminderItem[]> {
    const context = await this.licenseContext(this.prisma);
    const drivers = await this.prisma.driver.findMany({
      where: dueLicenseWhere(context),
      select: {
        id: true,
        firstName: true,
        middleName: true,
        lastName: true,
        licenseExpiresOn: true,
      },
    });
    return drivers.map((driver) => {
      const dueDate = toDay(driver.licenseExpiresOn);
      const status = licenseStatus(dueDate, context.today, context.windowDays);
      return {
        kind: 'DRIVER_LICENSE',
        status: status === 'EXPIRED' ? 'EXPIRED' : 'EXPIRING_SOON',
        dueDate,
        daysLeft: daysUntil(context.today, dueDate),
        vehicle: null,
        driver: { id: driver.id, name: formatPersonName(driver) },
        recordId: driver.id,
      };
    });
  }

  private assertPartner(
    tx: Tx,
    partnerId: string | null | undefined,
    currentId?: string,
  ): Promise<void> {
    return assertLookupReferences(tx, [
      { field: 'partnerId', type: 'PARTNER', id: partnerId, currentId },
    ]);
  }

  private async loadForChange(tx: Tx, driverId: string): Promise<DriverRecord> {
    await tx.$queryRaw`SELECT id FROM drivers WHERE id = ${driverId}::uuid FOR UPDATE`;
    const record = await this.findReadable(tx, driverId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'update',
      subject('Driver', record),
    );
    return record;
  }

  private async findReadable(
    client: Tx,
    driverId: string,
  ): Promise<DriverRecord> {
    const record = await client.driver.findFirst({
      where: { AND: [this.readScope(), { id: driverId }] },
      select: driverSelect,
    });
    if (!record) throw new NotFoundException();
    return record;
  }

  private async toView(record: DriverRecord, client: Tx): Promise<DriverView> {
    return toDriverView(
      record,
      this.ability(),
      await this.licenseContext(client),
    );
  }

  private async audited(
    tx: Tx,
    after: DriverRecord,
    before?: DriverRecord,
  ): Promise<AuditedResult<DriverView>> {
    return {
      value: await this.toView(after, tx),
      audit: {
        entityType: 'Driver',
        entityId: after.id,
        actorId: this.userId(),
        before: before && toDriverSnapshot(before),
        after: toDriverSnapshot(after),
      },
    };
  }

  private async licenseContext(client: Tx): Promise<LicenseContext> {
    const { reminderWindowDays } = await this.settings.values(client);
    return { today: manilaDate(this.clock()), windowDays: reminderWindowDays };
  }

  private readScope(): Prisma.DriverWhereInput {
    return accessibleBy(this.ability(), 'read').ofType('Driver');
  }

  private userId(): string {
    return this.cls.get<AuthSession>(REQUEST_SESSION).user.id;
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}

function withDates(input: UpdateDriverInput) {
  const { birthdate, licenseIssuedOn, ...rest } = input;
  return {
    ...rest,
    birthdate: birthdate === undefined ? undefined : fromDay(birthdate),
    licenseIssuedOn:
      typeof licenseIssuedOn === 'string'
        ? fromDay(licenseIssuedOn)
        : licenseIssuedOn,
  };
}

/** AC-25.3 on edits: a new issue date must be before the current license's expiry. */
function assertLicenseDates(
  before: DriverRecord,
  input: UpdateDriverInput,
): void {
  const issuedOn = input.licenseIssuedOn;
  if (!issuedOn || toDay(before.licenseExpiresOn) > issuedOn) return;
  throw new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [
      {
        field: 'licenseIssuedOn',
        message: "The issue date must be before the current license's expiry.",
      },
    ],
  });
}

/** AC-25.2; `saveLicense` covers a concurrent save that races this check. */
async function assertLicenseFree(
  tx: Tx,
  licenseKey: string,
  exceptId?: string,
): Promise<void> {
  const taken = await tx.driver.findFirst({
    where: { licenseKey, id: exceptId ? { not: exceptId } : undefined },
    select: { id: true },
  });
  if (taken) throw licenseTaken();
}

function licenseTaken(): ApiException {
  const message = 'This license number is already used by another driver.';
  return new ApiException(409, 'CONFLICT', {
    message,
    details: [{ field: 'licenseNumber', message }],
  });
}

async function saveLicense(
  write: () => Promise<DriverRecord>,
): Promise<DriverRecord> {
  try {
    return await write();
  } catch (error) {
    // A concurrent save took the license number between the check and the write.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      throw licenseTaken();
    throw error;
  }
}
