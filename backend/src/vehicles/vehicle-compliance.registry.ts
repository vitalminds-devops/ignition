import { Injectable } from '@nestjs/common';
import type { Prisma } from '#src/generated/prisma/client.js';

type ComplianceStatus =
  'MISSING' | 'UPCOMING' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';
export type OverallCompliance =
  'COMPLIANT' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';

export interface ComplianceTypeState {
  status: ComplianceStatus;
  endDate: string | null;
  daysLeft: number | null;
}

export interface VehicleCompliance {
  overall: OverallCompliance;
  registration: ComplianceTypeState;
  insurance: ComplianceTypeState;
}

export interface InitialPeriod {
  type: 'REGISTRATION' | 'INSURANCE';
  referenceNumber: string;
  startDate: string;
  endDate: string;
  documentFileId: string;
  crDocumentFileId?: string;
}

/** Implemented by the compliance module, so vehicles never imports it. */
export interface VehicleComplianceProvider {
  getCompliance(
    vehicleIds: string[],
    client: Prisma.TransactionClient,
  ): Promise<Map<string, VehicleCompliance>>;
  createInitialPeriods(
    vehicleId: string,
    periods: InitialPeriod[],
    tx: Prisma.TransactionClient,
  ): Promise<void>;
}

const MISSING: ComplianceTypeState = {
  status: 'MISSING',
  endDate: null,
  daysLeft: null,
};
export const NO_COMPLIANCE: VehicleCompliance = {
  overall: 'MISSING',
  registration: MISSING,
  insurance: MISSING,
};

@Injectable()
export class VehicleComplianceRegistry {
  private provider?: VehicleComplianceProvider;

  register(provider: VehicleComplianceProvider): void {
    if (this.provider)
      throw new Error('Vehicle compliance is already registered.');
    this.provider = provider;
  }

  async getCompliance(
    vehicleIds: string[],
    client: Prisma.TransactionClient,
  ): Promise<Map<string, VehicleCompliance>> {
    if (!this.provider || !vehicleIds.length) return new Map();
    return this.provider.getCompliance(vehicleIds, client);
  }

  async createInitialPeriods(
    vehicleId: string,
    periods: InitialPeriod[],
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (!periods.length) return;
    if (!this.provider)
      throw new Error('Vehicle compliance is not registered.');
    await this.provider.createInitialPeriods(vehicleId, periods, tx);
  }
}
