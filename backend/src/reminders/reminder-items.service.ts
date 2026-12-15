import { Injectable } from '@nestjs/common';
import { ComplianceService } from '#src/compliance/compliance.service.js';
import { DriversService } from '#src/drivers/drivers.service.js';
import type { ReminderItem } from './reminder-digest.js';

/** Everything Expiring soon or Expired: registration, insurance, and licenses (BR-12). */
@Injectable()
export class ReminderItemsService {
  constructor(
    private readonly compliance: ComplianceService,
    private readonly drivers: DriversService,
  ) {}

  async list(): Promise<ReminderItem[]> {
    const [periods, licenses] = await Promise.all([
      this.compliance.dueItems(),
      this.drivers.dueLicenses(),
    ]);
    return [...periods, ...licenses];
  }
}
