import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Can } from '#src/authz/policies.guard.js';
import type { Paginated } from '#src/common/schemas.js';
import type { ReminderItem } from './reminder-digest.js';
import { ReminderItemsService } from './reminder-items.service.js';
import { listRemindersQuerySchema } from './reminders.schemas.js';
import type { ListRemindersQuery } from './reminders.schemas.js';

@ApiTags('Reminders')
@Can('read', 'Reminder')
@Controller('reminders')
export class RemindersController {
  constructor(private readonly reminders: ReminderItemsService) {}

  @Get()
  async list(
    @Query({ schema: listRemindersQuerySchema }) query: ListRemindersQuery,
  ): Promise<Paginated<ReminderItem>> {
    const { kind, status, sort, page, pageSize } = query;
    const sign = sort === 'dueDate:desc' ? -1 : 1;
    const items = (await this.reminders.list())
      .filter(
        (item) =>
          (!kind || item.kind === kind) && (!status || item.status === status),
      )
      .sort(
        (a, b) =>
          sign * a.dueDate.localeCompare(b.dueDate) ||
          reminderLabel(a).localeCompare(reminderLabel(b)),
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
    const items = await this.reminders.list();
    const expired = items.filter((item) => item.status === 'EXPIRED').length;
    return {
      expiringSoon: items.length - expired,
      expired,
      total: items.length,
    };
  }
}

/** The plate for a vehicle's papers; the driver's name for a license. */
function reminderLabel(item: ReminderItem): string {
  return item.vehicle?.plateNumber ?? item.driver?.name ?? '';
}
