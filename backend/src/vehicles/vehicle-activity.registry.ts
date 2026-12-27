import { Injectable } from '@nestjs/common';
import type { Prisma } from '#src/generated/prisma/client.js';
import type { JobOrderServiceType, VehicleActivity } from './vehicle-status.js';

/**
 * Reports one part of a vehicle's activity. Assignments report the current
 * driver, job orders the open job orders, and checklists the open trip, so
 * vehicles never imports them.
 */
export interface VehicleActivitySource {
  getActivity(
    vehicleId: string,
    tx: Prisma.TransactionClient,
  ): Promise<Partial<VehicleActivity>>;
}

@Injectable()
export class VehicleActivityRegistry {
  private readonly sources: VehicleActivitySource[] = [];

  register(source: VehicleActivitySource): void {
    this.sources.push(source);
  }

  async getActivity(
    vehicleId: string,
    tx: Prisma.TransactionClient,
  ): Promise<VehicleActivity> {
    const parts = await Promise.all(
      this.sources.map((source) => source.getActivity(vehicleId, tx)),
    );
    return {
      hasCurrentDriver: parts.some((part) => part.hasCurrentDriver === true),
      hasOpenJobOrders: parts.some(
        ({ hasOpenJobOrders, openJobOrderTypes }) =>
          hasOpenJobOrders === true || (openJobOrderTypes?.length ?? 0) > 0,
      ),
      hasOpenTrip: parts.some((part) => part.hasOpenTrip === true),
      openJobOrderTypes: parts.flatMap(
        (part): readonly JobOrderServiceType[] => part.openJobOrderTypes ?? [],
      ),
    };
  }
}
