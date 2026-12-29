import { Injectable } from '@nestjs/common';
import { ActivityEntity } from '../activity/activity.schema';
import { ActivityService } from '../activity/activity.service';
import { forbidden } from '../util/fail';
import type { Settings } from '../../settings/settings.defaults';
import type { Actor } from './actor';

export interface ExportRequest {
  includeRestricted: boolean;
  reason?: string;
}

/** Checks that someone may export, and leaves a record that they did. */
@Injectable()
export class ExportService {
  constructor(private readonly activity: ActivityService) {}

  async allow(
    actor: Actor,
    settings: Settings,
    request: ExportRequest,
    about: {
      entity: ActivityEntity;
      entityId: unknown;
      cycleId?: string;
      what: string;
    },
  ): Promise<void> {
    if (
      request.includeRestricted &&
      settings.visibility.restrictedExportsNeedHrLead &&
      !actor.isHrLead
    ) {
      return forbidden('Only an HR lead can export restricted fields');
    }
    // Restricted exports are always recorded, whatever the setting says.
    if (!settings.visibility.logExports && !request.includeRestricted) return;
    await this.activity.record(actor, {
      entity: about.entity,
      entityId: about.entityId,
      cycleId: about.cycleId ?? null,
      event: 'exported',
      title: `${about.what} exported`,
      detail: request.includeRestricted
        ? `With restricted fields: ${request.reason}`
        : null,
      restricted: request.includeRestricted,
    });
  }
}
