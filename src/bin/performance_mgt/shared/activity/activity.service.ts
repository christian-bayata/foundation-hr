import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as Joi from 'joi';
import { OrgRepository } from '../repository/org.repository';
import { date, oneOf, paging, Paging } from '../util/validation';
import { endOfDay, escapeRegex, meta, toCsv } from '../util/format';
import type { Actor } from '../access/actor';
import { ActivityEntity, PerformanceActivity } from './activity.schema';

@Injectable()
export class ActivityRepository extends OrgRepository<PerformanceActivity> {
  constructor(@InjectModel(PerformanceActivity.name) model: any) {
    super(model);
  }
}

export const activityQueryKeys: Joi.SchemaMap = {
  ...paging,
  event: Joi.string().max(60),
  from: date(),
  to: date(),
  format: oneOf(['json', 'csv']).default('json'),
};

export interface ActivityQuery extends Paging {
  event?: string;
  from?: Date;
  to?: Date;
  format?: 'json' | 'csv';
}

export type ActivityInput = Pick<
  PerformanceActivity,
  'entity' | 'event' | 'title'
> &
  Partial<
    Pick<
      PerformanceActivity,
      'cycleId' | 'detail' | 'affectedId' | 'affectedName' | 'restricted'
    >
  > & {
    entityId: unknown;
  };

@Injectable()
export class ActivityService {
  constructor(private readonly repository: ActivityRepository) {}

  /** @param actor - Who did it, or an organization id when the system did */
  async record(
    actor: Actor | string,
    ...entries: ActivityInput[]
  ): Promise<void> {
    const system = typeof actor === 'string';
    await this.repository.createMany(
      system ? actor : actor.organizationId,
      entries.map((entry) => ({
        ...entry,
        entityId: String(entry.entityId),
        actorId: system ? null : actor.id,
        actorName: system ? 'System' : actor.name,
        actorRole: system ? null : actor.roleLabel,
      })),
    );
  }

  async list(
    actor: Actor,
    where: { entity?: ActivityEntity; entityId?: string; cycleId?: string },
    query: ActivityQuery,
  ) {
    const filter: Record<string, any> = { ...where };
    if (!actor.isAdmin) filter.restricted = false;
    if (query.event) filter.event = query.event;
    if (query.from || query.to) {
      filter.createdAt = {
        ...(query.from ? { $gte: query.from } : {}),
        ...(query.to ? { $lte: endOfDay(query.to) } : {}),
      };
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [
        { title: pattern },
        { detail: pattern },
        { actorName: pattern },
        { affectedName: pattern },
      ];
    }

    if (query.format === 'csv') {
      const rows = await this.repository.find(actor.organizationId, filter, {
        sort: { createdAt: -1 },
        limit: 10_000,
      });
      return toCsv(
        'activity',
        rows.map((row) => ({
          when: row.createdAt,
          event: row.title,
          detail: row.detail,
          who: row.actorName,
          affected: row.affectedName,
        })),
        ['when', 'event', 'detail', 'who', 'affected'],
      );
    }

    const [items, total] = await Promise.all([
      this.repository.find(actor.organizationId, filter, {
        sort: { createdAt: -1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
      this.repository.count(actor.organizationId, filter),
    ]);
    return { items, meta: meta(total, query.page, query.limit) };
  }
}
