import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Can } from '#src/authz/policies.guard.js';
import type { Paginated } from '#src/common/schemas.js';
import { ComplianceService } from '#src/compliance/compliance.service.js';
import type { ReminderItem } from './reminder-digest.js';
import { listRemindersQuerySchema } from './reminders.schemas.js';
import type { ListRemindersQuery } from './reminders.schemas.js';

@ApiTags('Reminders')
@Can('read', 'Reminder')
@Controller('reminders')
export class RemindersController {
  constructor(private readonly compliance: ComplianceService) {}

  @Get()
  async list(
    @Query({ schema: listRemindersQuerySchema }) query: ListRemindersQuery,
  ): Promise<Paginated<ReminderItem>> {
    const { kind, status, sort, page, pageSize } = query;
    const sign = sort === 'dueDate:desc' ? -1 : 1;
    const items = (await this.compliance.dueItems())
      .filter(
        (item) =>
          (!kind || item.kind === kind) && (!status || item.status === status),
      )
      .sort(
        (a, b) =>
          sign * a.dueDate.localeCompare(b.dueDate) ||
          a.vehicle.plateNumber.localeCompare(b.vehicle.plateNumber),
      );
    return {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      meta: {
        page,
        pageSize,
        totalItems: items.length,
        totalPages: Math.ceil(items.length / pageSize),
      },
    };
  }

  @Get('summary')
  async summary(): Promise<{
    expiringSoon: number;
    expired: number;
    total: number;
  }> {
    const items = await this.compliance.dueItems();
    const expired = items.filter((item) => item.status === 'EXPIRED').length;
    return {
      expiringSoon: items.length - expired,
      expired,
      total: items.length,
    };
  }
}
