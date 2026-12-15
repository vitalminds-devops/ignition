import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audit } from '#src/audit/audit.decorator.js';
import type { AuditedResult } from '#src/audit/audit.interceptor.js';
import { Can } from '#src/authz/policies.guard.js';
import { updateSettingsSchema } from './settings.schemas.js';
import type { UpdateSettingsInput } from './settings.schemas.js';
import { SettingsService } from './settings.service.js';
import type { SettingsView } from './settings.service.js';

@ApiTags('Settings')
@Can('manage', 'Setting')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(): Promise<SettingsView> {
    return this.settings.get();
  }

  @Patch()
  @Audit('settings.updated')
  update(
    @Body({ schema: updateSettingsSchema }) input: UpdateSettingsInput,
  ): Promise<AuditedResult<SettingsView>> {
    return this.settings.update(input);
  }
}
