import { Injectable } from '@nestjs/common';

/** Feature modules report the header counts in `/auth/me` here, so auth never imports them (AC-13.1). */
@Injectable()
export class HeaderCountsRegistry {
  private countExpiring?: () => Promise<number>;

  registerExpiringItems(count: () => Promise<number>): void {
    this.countExpiring = count;
  }

  expiringItems(): Promise<number> {
    return this.countExpiring ? this.countExpiring() : Promise.resolve(0);
  }
}
