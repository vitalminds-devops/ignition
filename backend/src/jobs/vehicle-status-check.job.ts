import { Inject, Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { PrismaClient } from '#src/generated/prisma/client.js';
import type { DerivedVehicleStatus } from '#src/generated/prisma/enums.js';
import { VehiclesService } from '#src/vehicles/vehicles.service.js';
import { JOB_TIME_ZONE, JobRunsService } from './job-runs.service.js';

const JOB_NAME = 'vehicle-status-check';

@Injectable()
export class VehicleStatusCheckJob {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly vehicles: VehiclesService,
    private readonly runs: JobRunsService,
    private readonly logger: PinoLogger,
  ) {}

  @Cron('0 0 2 * * *', { name: JOB_NAME, timeZone: JOB_TIME_ZONE })
  run(now = new Date()) {
    return this.runs.runOnce(
      JOB_NAME,
      async () => {
        const vehicles = await this.prisma.vehicle.findMany({
          select: { id: true },
          orderBy: { id: 'asc' },
        });
        for (const { id } of vehicles) {
          const drift = await this.prisma.$transaction(async (tx) => {
            const rows = await tx.$queryRaw<
              { derivedStatus: DerivedVehicleStatus }[]
            >`SELECT derived_status AS "derivedStatus" FROM vehicles WHERE id = ${id}::uuid FOR UPDATE`;
            const vehicle = rows.at(0);
            if (!vehicle) return null;
            const updated = await this.vehicles.recalculateStatus(id, tx, {
              lockedStatus: vehicle.derivedStatus,
              auditAction: 'vehicle.status_drift',
            });
            if (updated.derivedStatus === vehicle.derivedStatus) return null;
            return { from: vehicle.derivedStatus, to: updated.derivedStatus };
          });
          if (drift)
            this.logger.info({
              event: 'vehicle.status_drift',
              vehicleId: id,
              ...drift,
            });
        }
        return 'DONE';
      },
      now,
    );
  }
}
