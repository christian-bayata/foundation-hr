import { Injectable } from '@nestjs/common';
import type { Actor } from '../shared/access/actor';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
import { PeopleService } from '../shared/people/people.service';
import { badRequest, forbidden } from '../shared/util/fail';
import { CycleRepository } from '../cycles/cycle.repository';
import { fitsPerspectives } from './weights.rules';
import { PerformanceSettingsRepository } from './settings.repository';
import {
  DEFAULT_SETTINGS,
  Settings,
  SETTINGS_SECTIONS,
  SettingsSection,
  WeightSet,
} from './settings.defaults';

const isPlain = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Date);

/** Lays changes over a base. Lists are replaced whole; objects are merged. */
export function overlay<T>(base: T, change: unknown): T {
  if (change === undefined) return base;
  if (!isPlain(base) || !isPlain(change)) return change as T;
  const merged: Record<string, any> = { ...base };
  for (const [key, value] of Object.entries(change))
    merged[key] = overlay((base as any)[key], value);
  return merged as T;
}

/** What only makes sense when two settings are read together. */
export function checkSection(
  section: SettingsSection,
  value: any,
): string | null {
  if (section === 'okr') {
    if (value.minObjectives > value.maxObjectives)
      return 'The fewest objectives cannot be more than the most';
    if (value.minKeyResults > value.maxKeyResults)
      return 'The fewest key results cannot be more than the most';
  }
  if (section === 'ratings') {
    const count = { three_bands: 3, four_bands: 4, five_bands: 5 }[
      value.model as string
    ];
    if (value.bands.length !== count)
      return `The ${value.model.replace('_', '-')} model needs ${count} bands`;
  }
  if (section === 'bsc') {
    if (
      value.weightsSetBy === 'head_of_department' &&
      value.weightsVaryBy !== 'department'
    )
      return 'Heads of department can only set weights that vary by department';
    if (
      value.weightSets.some(
        (set: WeightSet) => !fitsPerspectives(set.weights, value.perspectives),
      )
    )
      return 'Some departments or job families have their own weights for the old perspectives. Set them back to the standard first.';
  }
  if (
    section === 'workflow' &&
    value.committeeChairId &&
    !value.committeeIds.includes(value.committeeChairId)
  ) {
    return 'The committee chair must be a member of the committee';
  }
  return null;
}

@Injectable()
export class PerformanceSettingsService {
  constructor(
    private readonly repository: PerformanceSettingsRepository,
    private readonly cycles: CycleRepository,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
  ) {}

  async get(organizationId: string): Promise<Settings> {
    const stored = await this.repository.findOne(organizationId, {});
    return overlay(DEFAULT_SETTINGS, stored?.sections ?? {});
  }

  async retrieve(actor: Actor, section?: SettingsSection) {
    const [settings, stored] = await Promise.all([
      this.get(actor.organizationId),
      this.repository.findOne(actor.organizationId, {}),
    ]);
    const changedSections = SETTINGS_SECTIONS.filter(
      (key) => stored?.sections?.[key] !== undefined,
    );
    return {
      settings: section ? { [section]: settings[section] } : settings,
      changedSections,
    };
  }

  async update(
    actor: Actor,
    section: SettingsSection,
    change: Record<string, any>,
  ) {
    const current = await this.get(actor.organizationId);
    const next: any = overlay(current[section], change);
    const problem = checkSection(section, next);
    if (problem) return badRequest(problem);
    if (section === 'visibility' && !actor.isHrLead)
      return forbidden('Only an HR lead can change who sees results');
    if (section === 'workflow') {
      const directory = await this.people.directory(actor.organizationId);
      next.committeeIds = [
        ...new Set(
          next.committeeIds.map(
            (id: string) => directory.require(id, 'committee member').id,
          ),
        ),
      ];
      next.committeeChairId = directory.get(next.committeeChairId)?.id ?? null;
    }

    await this.repository.setSection(actor.organizationId, section, next);
    if (section === 'ratings' && next.appliesTo === 'new_cycles_and_drafts') {
      await this.cycles.updateMany(
        actor.organizationId,
        { status: 'draft' },
        { $set: { bands: next.bands, weights: next.weights } },
      );
    }
    await this.activity.record(actor, {
      entity: ActivityEntity.SETTINGS,
      entityId: section,
      event: 'settings_changed',
      title: 'Performance settings changed',
      detail: `${section}: ${Object.keys(change).join(', ')}`,
    });
    return { [section]: next };
  }

  async reset(actor: Actor, section: SettingsSection) {
    if (section === 'visibility' && !actor.isHrLead)
      return forbidden('Only an HR lead can change who sees results');
    await this.repository.setSection(actor.organizationId, section, null);
    await this.activity.record(actor, {
      entity: ActivityEntity.SETTINGS,
      entityId: section,
      event: 'settings_reset',
      title: 'Performance settings reset to the defaults',
      detail: section,
    });
    return { [section]: DEFAULT_SETTINGS[section] };
  }
}
