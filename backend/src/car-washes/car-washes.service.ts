import { ForbiddenError, subject } from '@casl/ability';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { findPage } from '#src/common/pagination.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { AuditService } from '#src/audit/audit.service.js';
import { REQUEST_SESSION } from '#src/auth/session.guards.js';
import type { AuthSession } from '#src/auth/sessions.service.js';
import { accessibleBy } from '#src/authz/casl-prisma.js';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import { REQUEST_ABILITY } from '#src/authz/policies.guard.js';
import { ApiException } from '#src/common/api-error.js';
import { assertCapturedAt } from '#src/common/captured-at.js';
import { CLOCK } from '#src/common/clock.js';
import { assertDayAtMost } from '#src/common/field-error.js';
import type { Clock } from '#src/common/clock.js';
import type { Paginated } from '#src/common/schemas.js';
import { manilaDate } from '#src/compliance/compliance-status.js';
import { fromDay } from '#src/compliance/compliance-view.js';
import { FilesService } from '#src/files/files.service.js';
import { Prisma, PrismaClient } from '#src/generated/prisma/client.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import type { VehicleRef } from '#src/vehicles/vehicles.service.js';
import {
  carWashSelect,
  toCarWashSnapshot,
  toCarWashView,
} from './car-wash-view.js';
import type { CarWashRecord, CarWashView } from './car-wash-view.js';
import type {
  CreateCarWashInput,
  ListCarWashVehicleOptionsQuery,
  ListCarWashesQuery,
  UpdateCarWashInput,
} from './car-washes.schemas.js';

type Tx = Prisma.TransactionClient;

function invalid(field: string, message: string): ApiException {
  return new ApiException(400, 'VALIDATION_FAILED', {
    message: 'Some fields are invalid.',
    details: [{ field, message }],
  });
}

@Injectable()
export class CarWashesService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly cls: ClsService,
    private readonly audit: AuditService,
    private readonly vehicles: VehiclesService,
    private readonly files: FilesService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** AC-31.2, AC-32.1: Drivers see only their own. */
  async list(query: ListCarWashesQuery): Promise<Paginated<CarWashView>> {
    const { page, pageSize } = query;
    const where: Prisma.CarWashWhereInput = {
      AND: [
        this.readScope(),
        {
          vehicleId: query.vehicleId,
          driverId: query.driverId,
          washDate: {
            gte: query.from ? fromDay(query.from) : undefined,
            lte: query.to ? fromDay(query.to) : undefined,
          },
        },
      ],
    };
    const direction = query.sort === 'washDate:asc' ? 'asc' : 'desc';
    const [records, totalItems] = await Promise.all([
      findPage(page, pageSize, (offset) =>
        this.prisma.carWash.findMany({
          where,
          orderBy: [{ washDate: direction }, { createdAt: direction }],
          select: carWashSelect,
          skip: offset,
          take: pageSize,
        }),
      ),
      this.prisma.carWash.count({ where }),
    ]);
    return {
      items: records.map(toCarWashView),
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async get(carWashId: string): Promise<CarWashView> {
    return toCarWashView(await this.findReadable(this.prisma, carWashId));
  }

  listVehicleOptions(
    query: ListCarWashVehicleOptionsQuery,
  ): Promise<Paginated<VehicleRef>> {
    return this.vehicles.listWashVehicleOptions(query);
  }

  /** US-31, US-32: a wash with its photo, for the Driver themselves or a named driver. */
  async create(input: CreateCarWashInput): Promise<AuditedResult<CarWashView>> {
    const { capturedAt, ...fields } = input;
    const now = this.clock();
    if (capturedAt) assertCapturedAt(capturedAt, now);
    else assertDayAtMost(input.washDate, manilaDate(now), 'washDate');
    const tx = this.audit.getTransaction();
    const driverId = await this.resolveDriver(tx, input.driverId);
    ForbiddenError.from(this.ability()).throwUnlessCan(
      'create',
      subject('CarWash', { driverId }),
    );
    await this.vehicles.assertCompanyInService(tx, input.vehicleId);
    await this.attachPhoto(tx, input.photoFileId);
    const record = await tx.carWash.create({
      data: {
        ...fields,
        driverId,
        washDate: fromDay(capturedAt ? manilaDate(capturedAt) : input.washDate),
        createdById: this.session().user.id,
      },
      select: carWashSelect,
    });
    return this.audited(record);
  }

  /** AC-32.1, BR-30: edits are audited; Drivers edit only their own. */
  async update(
    carWashId: string,
    input: UpdateCarWashInput,
  ): Promise<AuditedResult<CarWashView>> {
    const tx = this.audit.getTransaction();
    await tx.$queryRaw`SELECT id FROM car_washes WHERE id = ${carWashId}::uuid FOR UPDATE`;
    const before = await this.findReadable(tx, carWashId);
    const ability = ForbiddenError.from(this.ability());
    ability.throwUnlessCan('update', subject('CarWash', before));
    if (input.washDate !== before.washDate.toISOString().slice(0, 10)) {
      assertDayAtMost(input.washDate, manilaDate(this.clock()), 'washDate');
    }
    const driverId =
      input.driverId === undefined || input.driverId === before.driverId
        ? before.driverId
        : await this.resolveDriver(tx, input.driverId);
    ability.throwUnlessCan('update', subject('CarWash', { driverId }));
    if (input.vehicleId && input.vehicleId !== before.vehicle.id)
      await this.vehicles.assertCompanyInService(tx, input.vehicleId);
    if (input.photoFileId && input.photoFileId !== before.photo.id)
      await this.attachPhoto(tx, input.photoFileId);
    const after = await tx.carWash.update({
      where: { id: carWashId },
      data: {
        ...input,
        driverId,
        washDate: input.washDate && fromDay(input.washDate),
      },
      select: carWashSelect,
    });
    return this.audited(after, before);
  }

  /** Drivers record for themselves; office roles name an active driver. */
  private async resolveDriver(
    tx: Tx,
    requested: string | undefined,
  ): Promise<string> {
    const { user } = this.session();
    if (user.role === 'DRIVER' && user.driverId) return user.driverId;
    if (!requested) throw invalid('driverId', 'Choose a driver.');
    const driver = await tx.driver.findUnique({
      where: { id: requested },
      select: { isActive: true },
    });
    if (!driver) throw invalid('driverId', 'Choose a driver from the list.');
    if (!driver.isActive) {
      throw new ApiException(422, 'DRIVER_INACTIVE', {
        message: 'Choose an active driver.',
      });
    }
    return requested;
  }

  private attachPhoto(tx: Tx, photoId: string): Promise<void> {
    return this.files.lockForAttachment(
      tx,
      photoId,
      'CAR_WASH_PHOTO',
      this.session().user.id,
    );
  }

  private async findReadable(
    client: Tx,
    carWashId: string,
  ): Promise<CarWashRecord> {
    const record = await client.carWash.findFirst({
      where: { AND: [this.readScope(), { id: carWashId }] },
      select: carWashSelect,
    });
    if (!record) throw new NotFoundException();
    return record;
  }

  private audited(
    after: CarWashRecord,
    before?: CarWashRecord,
  ): AuditedResult<CarWashView> {
    return {
      value: toCarWashView(after),
      audit: {
        entityType: 'CarWash',
        entityId: after.id,
        actorId: this.session().user.id,
        before: before && toCarWashSnapshot(before),
        after: toCarWashSnapshot(after),
      },
    };
  }

  private readScope(): Prisma.CarWashWhereInput {
    return accessibleBy(this.ability(), 'read').ofType('CarWash');
  }

  private session(): AuthSession {
    return this.cls.get<AuthSession>(REQUEST_SESSION);
  }

  private ability(): AppAbility {
    return this.cls.get<AppAbility>(REQUEST_ABILITY);
  }
}
