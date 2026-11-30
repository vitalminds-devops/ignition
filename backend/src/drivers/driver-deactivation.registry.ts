import { Injectable } from '@nestjs/common';
import type { Prisma } from '#src/generated/prisma/client.js';

/** Work that must happen in the same transaction when a driver is deactivated (AC-25.5). */
export interface DriverDeactivationHook {
  onDeactivate(
    driverId: string,
    actorId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void>;
}

/** Assignments register here, so drivers never imports them. */
@Injectable()
export class DriverDeactivationRegistry {
  private readonly hooks: DriverDeactivationHook[] = [];

  register(hook: DriverDeactivationHook): void {
    this.hooks.push(hook);
  }

  async run(
    driverId: string,
    actorId: string,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    // Sequential: they share one interactive transaction.
    for (const hook of this.hooks)
      await hook.onDeactivate(driverId, actorId, tx);
  }
}
