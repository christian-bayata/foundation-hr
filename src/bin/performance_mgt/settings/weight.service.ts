import { Injectable } from '@nestjs/common';
import { Actor, canReadAll } from '../shared/access/actor';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
import { PeopleRepository } from '../shared/people/people.repository';
import {
  Department,
  Directory,
  PeopleService,
} from '../shared/people/people.service';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import type { Settings, WeightSet } from './settings.defaults';
import { PerformanceSettingsRepository } from './settings.repository';
import { PerformanceSettingsService } from './settings.service';
import { fitsPerspectives, perspectivesFor } from './weights.rules';

type Scorecard = Settings['bsc'];
interface Target {
  departmentId?: string;
  jobFamily?: string;
}

/** Scorecard weights that differ from the standard ones. */
@Injectable()
export class PerspectiveWeightService {
  constructor(
    private readonly settings: PerformanceSettingsService,
    private readonly repository: PerformanceSettingsRepository,
    private readonly people: PeopleService,
    private readonly records: PeopleRepository,
    private readonly activity: ActivityService,
  ) {}

  async list(actor: Actor) {
    const [{ bsc }, directory] = await Promise.all([
      this.settings.get(actor.organizationId),
      this.people.directory(actor.organizationId),
    ]);
    const departments = directory.departments.filter(
      (item) => canReadAll(actor) || item.headId === actor.id,
    );
    if (!canReadAll(actor) && !departments.length)
      return forbidden(
        'Only performance admins and heads of department see these weights',
      );
    const head = {
      weightsSetBy: bsc.weightsSetBy,
      weightsVaryBy: bsc.weightsVaryBy,
      standard: bsc.perspectives,
    };
    if (bsc.weightsVaryBy === 'department')
      return {
        ...head,
        items: departments.map((item) => ({
          departmentId: item.id,
          department: item.name,
          perspectives: perspectivesFor(bsc, { departmentId: item.id }),
          usesStandard: !bsc.weightSets.some(
            (set) =>
              set.departmentId === item.id &&
              fitsPerspectives(set.weights, bsc.perspectives),
          ),
          canChange: this.mayChange(actor, bsc, item),
        })),
      };
    return {
      ...head,
      items:
        bsc.weightsVaryBy === 'job_family' && canReadAll(actor)
          ? bsc.weightSets
              .filter((set) => set.jobFamily !== null)
              .map((set) => ({
                jobFamily: set.jobFamily,
                jobTitleCodes: set.jobTitleCodes,
                perspectives: perspectivesFor(bsc, {
                  jobTitleCode: set.jobTitleCodes[0],
                }),
                canChange: actor.isAdmin,
              }))
          : [],
    };
  }

  async save(
    actor: Actor,
    body: Target & {
      jobTitleCodes?: string[];
      weights: Record<string, number>;
    },
  ) {
    const { bsc, directory } = await this.open(actor, body);
    if (!fitsPerspectives(body.weights, bsc.perspectives))
      return badRequest(
        `Give a weight for each perspective: ${bsc.perspectives.map((item) => item.key).join(', ')}`,
      );
    const codes = body.jobTitleCodes ?? [];
    if (body.jobFamily)
      await this.checkTitles(actor.organizationId, bsc, body.jobFamily, codes);
    const set: WeightSet = {
      departmentId: body.departmentId ?? null,
      jobFamily: body.jobFamily ?? null,
      jobTitleCodes: codes,
      weights: body.weights,
    };
    await this.repository.setWeights(actor.organizationId, this.key(body), set);
    await this.log(actor, body, directory, 'changed');
    return set;
  }

  /** Goes back to the standard weights. */
  async remove(actor: Actor, target: Target) {
    const { bsc, directory } = await this.open(actor, target);
    const [[field, value]] = Object.entries(this.key(target)) as [
      [keyof WeightSet, string],
    ];
    if (!bsc.weightSets.some((set) => set[field] === value))
      return notFound('These already use the standard weights');
    await this.repository.setWeights(
      actor.organizationId,
      this.key(target),
      null,
    );
    await this.log(actor, target, directory, 'set back to the standard');
    return { removed: true };
  }

  // ---- Inside ----

  private key(target: Target): Partial<WeightSet> {
    return target.departmentId
      ? { departmentId: target.departmentId }
      : { jobFamily: target.jobFamily };
  }

  /** A head sets their own department's. An admin steps in when it has no head. */
  private mayChange(
    actor: Actor,
    bsc: Scorecard,
    department: Department,
  ): boolean {
    return bsc.weightsSetBy === 'head_of_department'
      ? department.headId
        ? department.headId === actor.id
        : actor.isAdmin
      : actor.isAdmin;
  }

  private async open(actor: Actor, target: Target) {
    const [{ bsc }, directory] = await Promise.all([
      this.settings.get(actor.organizationId),
      this.people.directory(actor.organizationId),
    ]);
    const kind = target.departmentId ? 'department' : 'job_family';
    const department = directory.department(target.departmentId);
    if (target.departmentId && !department)
      return badRequest('Department not found');
    if (!(department ? this.mayChange(actor, bsc, department) : actor.isAdmin))
      return forbidden(
        bsc.weightsSetBy === 'head_of_department'
          ? 'Only the head of this department sets its weights'
          : 'Only a performance admin sets scorecard weights',
      );
    if (bsc.weightsVaryBy !== kind)
      return conflict(
        bsc.weightsVaryBy === 'nothing'
          ? 'Scorecard weights are the same for everyone. Change that in settings first.'
          : `Scorecard weights vary by ${bsc.weightsVaryBy.replace('_', ' ')}`,
      );
    return { bsc, directory };
  }

  private async checkTitles(
    organizationId: string,
    bsc: Scorecard,
    jobFamily: string,
    codes: string[],
  ): Promise<void> {
    const known = new Set(
      (await this.records.jobTitles(organizationId)).map((item) => item.code),
    );
    const unknown = codes.filter((code) => !known.has(code));
    if (unknown.length)
      badRequest(`These job titles do not exist: ${unknown.join(', ')}`);
    const other = bsc.weightSets.find(
      (set) =>
        set.jobFamily !== null &&
        set.jobFamily !== jobFamily &&
        set.jobTitleCodes.some((code) => codes.includes(code)),
    );
    if (other)
      conflict(`${other.jobFamily} already has one of these job titles`);
  }

  private log(
    actor: Actor,
    target: Target,
    directory: Directory,
    what: string,
  ): Promise<void> {
    const name =
      target.jobFamily ?? directory.department(target.departmentId)?.name;
    return this.activity.record(actor, {
      entity: ActivityEntity.SETTINGS,
      entityId: 'bsc',
      event: 'settings_changed',
      title: 'Scorecard weights changed',
      detail: `${name}: ${what}`,
    });
  }
}
