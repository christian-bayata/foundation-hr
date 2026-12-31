import { Injectable, OnModuleInit } from '@nestjs/common';
import { buildEmail } from '../../../email/email';
import { SessionRepository } from '../calibration/session.repository';
import { CycleRepository } from '../cycles/cycle.repository';
import { employeesCanSee } from '../cycles/cycle.rules';
import type { Cycle } from '../cycles/cycle.schema';
import { CycleService } from '../cycles/cycle.service';
import { PlanRequestRepository } from '../plans/plan-request.schema';
import { Actor, canReadAll, canReadPerson } from '../shared/access/actor';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { PeopleService } from '../shared/people/people.service';
import { NotifyService } from '../shared/notify/notify.service';
import { isDuplicateKey, Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import { addDays, endOfDay, matches, paginate } from '../shared/util/format';
import type { Paging } from '../shared/util/validation';
import type { Appeal } from './appeal.schema';
import { AppealRepository, AppraisalRepository } from './appraisal.repository';
import { AppraisalService } from './appraisal.service';
import type { Appraisal } from './appraisal.schema';

/** Days an employee has to respond, and an appeal reviewer has to decide. */
const RESPONSE_DAYS = 14;

@Injectable()
export class ReleaseService implements OnModuleInit {
  constructor(
    private readonly cycleRepository: CycleRepository,
    private readonly cycles: CycleService,
    private readonly appraisals: AppraisalRepository,
    private readonly service: AppraisalService,
    private readonly appeals: AppealRepository,
    private readonly sessions: SessionRepository,
    private readonly requests: PlanRequestRepository,
    private readonly people: PeopleService,
    private readonly notify: NotifyService,
    private readonly activity: ActivityService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('results-release', (now) => this.runReleases(now));
  }

  // ---- Release ----

  async schedule(
    actor: Actor,
    cycleId: string,
    body: { managersAt: Date; employeesAt: Date; respondBy?: Date },
    now = new Date(),
  ) {
    const cycle = await this.cycles.requireOpen(actor.organizationId, cycleId);
    if (cycle.release && cycle.release.managersAt <= now)
      return conflict('Results have already gone to managers');
    if (body.managersAt < now)
      return badRequest('Choose a time that has not passed');
    const pending = await this.appraisals.find(
      actor.organizationId,
      { cycleId, status: { $nin: ['signed_off', 'exempt'] } },
      { select: 'person status' },
    );
    if (pending.length)
      return conflict(
        `${pending.length} people are not signed off or exempt yet`,
      );
    if (
      !(await this.appraisals.count(actor.organizationId, {
        cycleId,
        status: 'signed_off',
      }))
    ) {
      return conflict('There are no results to release');
    }
    const release = {
      managersAt: body.managersAt,
      employeesAt: body.employeesAt,
      respondBy: endOfDay(
        body.respondBy ?? addDays(body.employeesAt, RESPONSE_DAYS),
      ),
      scheduledById: actor.id,
      managersToldAt: null,
      employeesToldAt: null,
    };
    const saved = await this.cycleRepository.update(
      actor.organizationId,
      { _id: cycleId, status: 'active' },
      { release },
    );
    if (!saved)
      return conflict(
        'This cycle has just been changed. Reload it and try again.',
      );
    await this.log(
      actor,
      saved,
      'release_scheduled',
      'Results release scheduled',
      `Managers ${body.managersAt.toDateString()}, employees ${body.employeesAt.toDateString()}`,
    );
    return saved.release;
  }

  async cancel(
    actor: Actor,
    cycleId: string,
    reason: string,
    now = new Date(),
  ) {
    await this.cycles.require(actor.organizationId, cycleId);
    const saved = await this.cycleRepository.update(
      actor.organizationId,
      { _id: cycleId, 'release.managersAt': { $gt: now } },
      { release: null },
    );
    if (!saved)
      return conflict(
        'There is no release to cancel, or results have already gone to managers',
      );
    await this.log(
      actor,
      saved,
      'release_cancelled',
      'Results release cancelled',
      reason,
    );
    return { cancelled: true };
  }

  /** Tells people on the day. What they can see depends on the dates alone. */
  async runReleases(now: Date): Promise<void> {
    const cycles = await this.cycleRepository.findAcrossOrganizations({
      status: 'active',
      'release.managersAt': { $lte: now },
    });
    for (const cycle of cycles) {
      const cycleId = String(cycle._id);
      if (await this.mark(cycle, 'managersToldAt', now)) {
        const items = await this.appraisals.find(cycle.organizationId, {
          cycleId,
          status: 'signed_off',
        });
        await this.service.tell(
          cycle.organizationId,
          items.map((item) => item.managerId),
          {
            title: `Results for ${cycle.name} are ready for you`,
            message: `You can see your team’s results. They reach employees on ${cycle.release!.employeesAt.toDateString()}.`,
            entityId: cycleId,
            design: (options, manager) => {
              const team = items.filter(
                (item) => item.managerId === manager.id,
              );
              return buildEmail(
                'AP-11',
                {
                  result_date: cycle.release!.employeesAt,
                  team_size: team.length,
                  changed: team.filter(
                    (item) => item.finalBand && item.finalBand !== item.band,
                  ).length,
                },
                options,
              );
            },
          },
        );
        await this.requestPlans(cycle, items);
        await this.log(
          cycle.organizationId,
          cycle,
          'results_sent_to_managers',
          'Results sent to managers',
        );
      }
      if (
        cycle.release!.employeesAt <= now &&
        (await this.mark(cycle, 'employeesToldAt', now))
      ) {
        const settings = await this.cycles.settingsOf(cycle);
        if (settings.notifications.resultsPublished) {
          const items = await this.appraisals.find(
            cycle.organizationId,
            { cycleId, status: 'signed_off' },
            { select: 'person managerName' },
          );
          await this.service.tell(
            cycle.organizationId,
            items.map((item) => item.person.id),
            {
              title: `Your result for ${cycle.name} is ready`,
              message: `Please read it, then acknowledge or appeal it by ${cycle.release!.respondBy.toDateString()}.`,
              entityId: cycleId,
              design: (options, person) =>
                buildEmail(
                  'AP-12',
                  {
                    cycle: cycle.name,
                    manager: items.find((item) => item.person.id === person.id)
                      ?.managerName,
                    manager_first: null,
                    talk_date: null,
                    answer_by: cycle.release!.respondBy,
                  },
                  options,
                ),
            },
          );
        }
        await this.log(
          cycle.organizationId,
          cycle,
          'results_published',
          'Results published',
        );
      }
      if (cycle.release!.respondBy <= now) {
        const open = await this.appeals.count(cycle.organizationId, {
          cycleId,
          status: { $ne: 'decided' },
        });
        if (open) continue;
        const done = await this.cycleRepository.update(
          cycle.organizationId,
          { _id: cycle._id, status: 'active' },
          { status: 'completed', completedAt: now },
        );
        if (done)
          await this.log(
            cycle.organizationId,
            cycle,
            'cycle_completed',
            'Cycle completed',
          );
      }
    }
  }

  // ---- Appeals ----

  async listAppeals(
    actor: Actor,
    query: Paging & { cycleId: string; status?: string },
    now = new Date(),
  ) {
    const where: Record<string, any> = { cycleId: query.cycleId };
    if (query.status) where.status = query.status;
    const [items, managed] = await Promise.all([
      this.appeals.find(actor.organizationId, where, {
        sort: { createdAt: -1 },
      }),
      this.appraisals.find(
        actor.organizationId,
        { cycleId: query.cycleId, managerId: actor.id },
        { select: '_id' },
      ),
    ]);
    const team = new Set(managed.map((item) => String(item._id)));
    const rows = items
      .filter(
        (item) =>
          this.appealRole(actor, item, team.has(item.appraisalId)) !== null,
      )
      .filter((item) => matches(query.search, item.person.name))
      .map((item) =>
        this.viewAppeal(actor, item, team.has(item.appraisalId), now),
      );
    return paginate(rows, query.page, query.limit);
  }

  async addAppeal(
    actor: Actor,
    appraisalId: string,
    body: Pick<Appeal, 'reason' | 'evidence'>,
    now = new Date(),
  ) {
    const { appraisal, cycle, viewer } = await this.service.load(
      actor,
      appraisalId,
    );
    if (viewer !== 'employee')
      return forbidden('Only the employee can appeal their result');
    if (!employeesCanSee(cycle, now) || appraisal.status !== 'signed_off')
      return conflict('Your result is not out yet');
    if (now > cycle.release!.respondBy)
      return conflict('The time to appeal has passed');
    if (appraisal.acknowledgement)
      return conflict('You have already acknowledged this result');
    try {
      const appeal = await this.appeals.create(actor.organizationId, {
        ...body,
        cycleId: appraisal.cycleId,
        appraisalId,
        person: appraisal.person,
        fromBand: appraisal.finalBand,
        dueBy: endOfDay(addDays(now, RESPONSE_DAYS)),
      });
      await this.service.log(actor, appraisal, {
        event: 'appeal_opened',
        title: 'Appeal opened',
      });
      await this.service.tell(actor, [appraisal.managerId], {
        title: `${appraisal.person.name} appealed their result`,
        message: 'Please add a statement to explain the result.',
        entityId: appeal._id,
      });
      return this.viewAppeal(actor, appeal, false, now);
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('You have already appealed this result');
      throw error;
    }
  }

  async assignAppeal(actor: Actor, appealId: string, reviewerId: string) {
    const { appeal, appraisal } = await this.loadAppeal(actor, appealId);
    if (appeal.person.id === actor.id)
      return forbidden('You cannot choose who reviews your own appeal');
    if (appeal.status === 'decided')
      return conflict('This appeal is already decided');
    const directory = await this.people.directory(actor.organizationId);
    const reviewer = directory.require(reviewerId, 'reviewer');
    const session = appraisal.sessionId
      ? await this.sessions.findById(actor.organizationId, appraisal.sessionId)
      : null;
    const involved = [
      appraisal.person.id,
      appraisal.managerId,
      appraisal.secondReviewerId,
      ...(session?.panel.map((member) => member.id) ?? []),
    ];
    if (!directory.isHead(reviewer.id))
      return badRequest('An appeal is reviewed by a head of department');
    if (involved.includes(reviewer.id))
      return badRequest(
        `${reviewer.name} took part in this rating. Choose someone who did not.`,
      );
    const saved = await this.saveAppeal(appeal, ['open', 'assigned'], {
      reviewerId: reviewer.id,
      reviewerName: reviewer.name,
      status: 'assigned',
    });
    await this.service.log(actor, appraisal, {
      event: 'appeal_assigned',
      title: 'Appeal assigned',
      detail: reviewer.name,
    });
    await this.notify.send(actor, [reviewer], {
      title: `Please review an appeal from ${appeal.person.name}`,
      message: `A decision is due by ${appeal.dueBy.toDateString()}.`,
      entityId: appealId,
      design: (options) =>
        buildEmail(
          'AP-16',
          { decide_by: appeal.dueBy, assigned_by: actor.name },
          options,
        ),
    });
    return saved;
  }

  async addStatement(actor: Actor, appealId: string, text: string) {
    const { appeal, appraisal } = await this.loadAppeal(actor, appealId);
    if (appraisal.managerId !== actor.id)
      return forbidden('Only the line manager can add a statement');
    const statement = {
      text,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
    };
    await this.saveAppeal(appeal, ['open', 'assigned'], { statement });
    await this.service.log(actor, appraisal, {
      event: 'appeal_statement_added',
      title: 'Manager statement added',
      restricted: true,
    });
    return statement;
  }

  /** The reviewer's word is final: one appeal, one decision. */
  async decide(
    actor: Actor,
    appealId: string,
    body: { outcome: 'upheld' | 'changed'; band?: string; explanation: string },
  ) {
    const { appeal, appraisal } = await this.loadAppeal(actor, appealId);
    if (appeal.reviewerId !== actor.id)
      return forbidden('Only the reviewer of this appeal can decide it');
    const cycle = await this.cycles.require(
      actor.organizationId,
      appeal.cycleId,
    );
    if (body.outcome === 'changed') {
      if (!cycle.bands.some((band) => band.key === body.band))
        return badRequest('Choose one of the bands of this cycle');
      if (body.band === appraisal.finalBand)
        return badRequest('That is the band they already have');
    }
    const saved = await this.saveAppeal(appeal, ['assigned'], {
      status: 'decided',
      outcome: body.outcome,
      toBand: body.band ?? null,
      explanation: body.explanation,
      decidedAt: new Date(),
    });
    if (body.outcome === 'changed') {
      await this.appraisals.update(
        actor.organizationId,
        { _id: appeal.appraisalId },
        { finalBand: body.band, finalReason: body.explanation },
      );
    }
    await this.service.log(actor, appraisal, {
      event: 'appeal_decided',
      title:
        body.outcome === 'changed'
          ? 'Appeal decided: rating changed'
          : 'Appeal decided: rating kept',
    });
    await this.service.tell(actor, [appeal.person.id, appraisal.managerId], {
      title: `The appeal for ${cycle.name} is decided`,
      message: 'Open the appraisal to read the decision.',
      entityId: appeal.appraisalId,
      design: (options, person) =>
        person.id === appeal.person.id
          ? buildEmail('AP-17', { decider: actor.name }, options)
          : null,
    });
    return saved;
  }

  // ---- Inside ----

  /** A recommendation for an improvement plan becomes a request once results are out. */
  private async requestPlans(
    cycle: Stored<Cycle>,
    items: Stored<Appraisal>[],
  ): Promise<void> {
    for (const item of items) {
      const recommended = [
        ...(item.manager?.recommendations ?? []),
        ...(item.secondReview?.recommendations ?? []),
      ];
      if (!recommended.includes('improvement_plan') || !item.managerId)
        continue;
      try {
        await this.requests.create(cycle.organizationId, {
          person: item.person,
          reason:
            item.manager?.recommendationNote ?? `Recommended in ${cycle.name}`,
          appraisalId: String(item._id),
          requestedById: item.managerId,
          requestedByName: item.managerName ?? 'Line manager',
        });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
  }

  private async mark(
    cycle: Stored<Cycle>,
    field: 'managersToldAt' | 'employeesToldAt',
    now: Date,
  ): Promise<boolean> {
    if (cycle.release![field]) return false;
    const saved = await this.cycleRepository.update(
      cycle.organizationId,
      {
        _id: cycle._id,
        status: 'active',
        'release.managersAt': { $lte: now },
        [`release.${field}`]: null,
      },
      { [`release.${field}`]: now },
    );
    return Boolean(saved);
  }

  private appealRole(
    actor: Actor,
    appeal: Appeal,
    manages: boolean,
  ): 'employee' | 'reviewer' | 'manager' | 'admin' | 'head' | null {
    if (appeal.person.id === actor.id) return 'employee';
    if (appeal.reviewerId === actor.id) return 'reviewer';
    if (canReadAll(actor)) return 'admin';
    if (manages) return 'manager';
    return canReadPerson(actor, appeal.person.id) ? 'head' : null;
  }

  private viewAppeal(
    actor: Actor,
    appeal: Stored<Appeal>,
    manages: boolean,
    now: Date,
  ) {
    const role = this.appealRole(actor, appeal, manages);
    const { statement, ...rest } = appeal;
    return {
      ...rest,
      role,
      overdue: appeal.status !== 'decided' && appeal.dueBy < now,
      statement: role === 'employee' ? undefined : statement,
    };
  }

  private async loadAppeal(actor: Actor, id: string) {
    const appeal =
      (await this.appeals.findById(actor.organizationId, id)) ??
      notFound('Appeal not found');
    const appraisal =
      (await this.appraisals.findById(
        actor.organizationId,
        appeal.appraisalId,
      )) ?? notFound('Appraisal not found');
    return { appeal, appraisal };
  }

  private async saveAppeal(
    appeal: Stored<Appeal>,
    from: string[],
    change: Partial<Appeal>,
  ) {
    const saved = await this.appeals.update(
      appeal.organizationId,
      { _id: appeal._id, status: { $in: from } },
      change,
    );
    return saved ?? conflict(`This appeal is ${appeal.status}`);
  }

  private log(
    actor: Actor | string,
    cycle: Stored<Cycle>,
    event: string,
    title: string,
    detail: string | null = null,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.CYCLE,
      entityId: cycle._id,
      cycleId: String(cycle._id),
      event,
      title,
      detail,
    });
  }
}
