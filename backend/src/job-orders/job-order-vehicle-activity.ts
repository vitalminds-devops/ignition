import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import type { Prisma } from '#src/generated/prisma/client.js';
import { VehicleActivityRegistry } from '#src/vehicles/vehicle-activity.registry.js';
import { workStatuses } from './job-order-transitions.js';

@Injectable()
export class JobOrderVehicleActivity implements OnModuleInit {
  constructor(private readonly registry: VehicleActivityRegistry) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async getActivity(vehicleId: string, tx: Prisma.TransactionClient) {
    const orders = await tx.jobOrder.findMany({
      where: { vehicleId, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      select: { status: true, serviceType: true },
    });
    return {
      hasOpenJobOrders: orders.length > 0,
      openJobOrderTypes: orders
        .filter(({ status }) => workStatuses.some((state) => state === status))
        .map(({ serviceType }) => serviceType),
    };
  }
}
