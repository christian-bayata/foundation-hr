import { Injectable, OnModuleInit } from '@nestjs/common';
import { buildEmail, longDate } from '../../../email/email';
import { AppraisalRepository } from '../appraisals/appraisal.repository';
import type { Appraisal } from '../appraisals/appraisal.schema';
import { GoalRepository } from '../goals/goal.repository';
import { goalProgress } from '../goals/goal.rules';
import { DEFAULT_SETTINGS, Settings } from '../settings/settings.defaults';
import {
  overlay,
  PerformanceSettingsService,
} from '../settings/settings.service';
import { Actor, canReadAll, departmentClause } from '../shared/access/actor';
import { ExportRequest, ExportService } from '../shared/access/export.service';
import { ActivityEntity } from '../shared/activity/activity.schema';
import {
  ActivityInput,
  ActivityQuery,
  ActivityService,
} from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { NotifyService } from '../shared/notify/notify.service';
import type { Message } from '../shared/notify/notify.service';
import {
  Directory,
  PeopleService,
  Person,
  personRef,
} from '../shared/people/people.service';
import type { Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import {
  daysBetween,
  endOfDay,
  escapeRegex,
  matches,
  meta,
  paginate,
  share,
  toCsv,
} from '../shared/util/format';
import { bandFor, overallScore } from '../shared/util/scoring';
import type { Paging } from '../shared/util/validation';
import { CycleRepository } from './cycle.repository';
import {
  canSecondReview,
  currentStage,
  hasOpened,
  planStages,
  resolveParticipants,
  secondReviewerFor,
  shiftStages,
  stageOf,
  stageProblem,
} from './cycle.rules';
import { Cycle, CycleStatus, STAGE, type CycleStage } from './cycle.schema';

type StoredCycle = Stored<Cycle>;
type StoredAppraisal = Stored<Appraisal>;
const SUBMITTED: string[] = [
  'second_review',
  'calibration',
  'final_sign_off',
  'signed_off',
];

@Injectable()
export class CycleService implements OnModuleInit {
  constructor(
    private readonly cycles: CycleRepository,
    private readonly appraisals: AppraisalRepository,
    private readonly goals: GoalRepository,
    private readonly settings: PerformanceSettingsService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('cycle-joiners', (now) => this.addJoiners(now));
    this.jobs.register('cycle-reminders', (now) => this.sendDueReminders(now));
  }

  // ---- Lookups other modules share ----

  async require(organizationId: string, id: string): Promise<StoredCycle> {
    return (
      (await this.cycles.findById(organizationId, id)) ??
      notFound('Cycle not found')
    );
  }

  /** A cycle people can work in right now: published and not paused. */
  async requireOpen(organizationId: string, id: string): Promise<StoredCycle> {
    const cycle = await this.require(organizationId, id);
    if (cycle.status === 'paused')
      return conflict(
        'This cycle is paused. Nothing can be submitted until it resumes.',
      );
    if (cycle.status !== 'active')
      return conflict(`This cycle is ${cycle.status}`);
    return cycle;
  }

  /** The settings a cycle runs on: its own copy, or the live ones for a draft. */
  async settingsOf(cycle: StoredCycle): Promise<Settings> {
    // Settings added after a cycle was published take their default.
    return cycle.settings
      ? overlay(DEFAULT_SETTINGS, cycle.settings)
      : this.settings.get(cycle.organizationId);
  }

  liveSettings(organizationId: string): Promise<Settings> {
    return this.settings.get(organizationId);
  }

  // ---- Reading ----

  async list(
    actor: Actor,
    query: Paging & {
      status?: CycleStatus;
      type?: string;
      framework?: string;
      stage?: string;
    },
  ) {
    const where: Record<string, any> = {};
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.framework) where.framework = query.framework;
    if (query.search) where.name = new RegExp(escapeRegex(query.search), 'i');
    if (!canReadAll(actor)) {
      const mine = await this.appraisals.find(
        actor.organizationId,
        {
          $or: [
            { 'person.id': actor.id },
            { managerId: actor.id },
            { secondReviewerId: actor.id },
            ...departmentClause(actor),
          ],
        },
        { select: 'cycleId' },
      );
      where._id = { $in: [...new Set(mine.map((item) => item.cycleId))] };
      where.status =
        query.status && query.status !== 'draft'
          ? query.status
          : { $ne: 'draft' };
    }

    let cycles = await this.cycles.find(actor.organizationId, where, {
      sort: { periodStart: -1 },
    });
    if (query.stage)
      cycles = cycles.filter(
        (cycle) => currentStage(cycle)?.key === query.stage,
      );
    const page = paginate(cycles, query.page, query.limit);
    if (!canReadAll(actor))
      return {
        items: page.items.map((cycle) => this.summary(cycle)),
        meta: page.meta,
      };

    const appraisals = await this.appraisals.find(
      actor.organizationId,
      { cycleId: { $in: page.items.map((cycle) => String(cycle._id)) } },
      { select: 'cycleId status' },
    );
    return {
      items: page.items.map((cycle) => {
        const own = appraisals.filter(
          (item) => item.cycleId === String(cycle._id),
        );
        return { ...this.summary(cycle), ...this.progress(own) };
      }),
      meta: page.meta,
    };
  }

  async retrieve(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    const appraisals = await this.appraisals.find(
      actor.organizationId,
      { cycleId: id },
      { select: 'status' },
    );
    return {
      ...cycle,
      currentStage: currentStage(cycle),
      ...this.progress(appraisals),
    };
  }

  async overview(actor: Actor, id?: string) {
    const cycle = id
      ? await this.require(actor.organizationId, id)
      : await this.cycles.findOne(
          actor.organizationId,
          { status: { $in: ['active', 'paused'] } },
          { periodStart: -1 },
        );
    if (!cycle) return { cycle: null };

    const cycleId = String(cycle._id);
    const [appraisals, goals] = await Promise.all([
      this.appraisals.find(actor.organizationId, { cycleId }),
      this.goals.find(
        actor.organizationId,
        { cycleId, level: 'employee' },
        { select: 'owner status' },
      ),
    ]);
    const settings = await this.settingsOf(cycle);
    const taking = appraisals.filter((item) => item.status !== 'exempt');
    const agreed = new Set(
      goals
        .filter((goal) => goal.status === 'active')
        .map((goal) => goal.owner?.id),
    );
    const stage = currentStage(cycle);
    return {
      cycle: this.summary(cycle),
      ...this.progress(appraisals),
      goalsAgreed: {
        people: taking.filter((item) => agreed.has(item.person.id)).length,
        of: taking.length,
      },
      missingSecondReviewers:
        settings.workflow.secondReviewer === 'none'
          ? null
          : taking.filter((item) => !item.secondReviewerId).length,
      waitingOn: stage
        ? (await this.outstanding(cycle, stage.key, appraisals)).length
        : 0,
      bands: cycle.bands.map((band) => {
        const count = taking.filter(
          (item) => (item.finalBand ?? item.band) === band.key,
        ).length;
        const rated = taking.filter(
          (item) => item.finalBand ?? item.band,
        ).length;
        return {
          key: band.key,
          name: band.name,
          people: count,
          percent: share(count, rated),
          guidePercent: band.guidePercent,
        };
      }),
      departments: this.byDepartment(taking),
    };
  }

  async listStages(actor: Actor, id: string, now = new Date()) {
    const cycle = await this.require(actor.organizationId, id);
    const appraisals = await this.appraisals.find(actor.organizationId, {
      cycleId: id,
    });
    const running = currentStage(cycle, now)?.key;
    return Promise.all(
      cycle.stages.map(async (stage) => {
        const waiting = await this.outstanding(cycle, stage.key, appraisals);
        const opened = stage.startDate <= now;
        return {
          ...stage,
          state: !opened
            ? 'upcoming'
            : stage.key === running
              ? 'current'
              : 'past',
          waitingOn: opened ? waiting.length : null,
          overdue:
            opened && waiting.length > 0 && endOfDay(stage.endDate) < now,
          daysLeft: opened ? daysBetween(now, endOfDay(stage.endDate)) : null,
        };
      }),
    );
  }

  // ---- Setting up ----

  async add(actor: Actor, body: any) {
    const settings = await this.settings.get(actor.organizationId);
    const { firstStageStart, ...fields } = body;
    const stages =
      body.stages ??
      planStages(settings.workflow.stages, firstStageStart ?? body.periodStart);
    const problem = stageProblem(stages);
    if (problem) return badRequest(problem);
    await this.checkParticipation(actor.organizationId, body.participation);

    const cycle = await this.cycles.create(actor.organizationId, {
      ...fields,
      stages,
      bands: body.bands ?? settings.ratings.bands,
      weights: body.weights ?? settings.ratings.weights,
      createdById: actor.id,
      createdByName: actor.name,
    });
    await this.log(actor, cycle, {
      event: 'cycle_created',
      title: 'Cycle created',
    });
    return cycle;
  }

  async update(actor: Actor, id: string, body: any) {
    const cycle = await this.require(actor.organizationId, id);
    if (!['draft', 'active', 'paused'].includes(cycle.status))
      return conflict(`This cycle is ${cycle.status}`);
    const periodStart = body.periodStart ?? cycle.periodStart;
    const periodEnd = body.periodEnd ?? cycle.periodEnd;
    if (periodEnd <= periodStart)
      return badRequest('The period must end after it starts');

    if (cycle.status !== 'draft') {
      const locked = ['framework', 'type', 'bands', 'participation'].filter(
        (key) => key in body,
      );
      if (locked.includes('participation'))
        return conflict(
          'Add or remove participants instead once a cycle is published',
        );
      if (locked.length)
        return conflict(
          `The ${locked.join(' and ')} cannot change once a cycle is published`,
        );
      if (body.weights && hasOpened(cycle, STAGE.CALIBRATION)) {
        return conflict('Score weights are locked once calibration opens');
      }
    }
    if (body.participation)
      await this.checkParticipation(actor.organizationId, body.participation);

    const saved = await this.cycles.update(
      actor.organizationId,
      { _id: id, status: cycle.status },
      body,
    );
    if (!saved)
      return conflict(
        'This cycle has just been changed. Reload it and try again.',
      );
    if (body.weights && cycle.status !== 'draft') await this.rescore(saved);
    await this.log(actor, saved, {
      event: 'cycle_updated',
      title: 'Cycle details changed',
      detail: Object.keys(body).join(', '),
    });
    return saved;
  }

  async updateStages(
    actor: Actor,
    id: string,
    stages: Cycle['stages'],
    now = new Date(),
  ) {
    const cycle = await this.require(actor.organizationId, id);
    if (!['draft', 'active', 'paused'].includes(cycle.status))
      return conflict(`This cycle is ${cycle.status}`);
    const problem = stageProblem(stages);
    if (problem) return badRequest(problem);
    if (cycle.status !== 'draft') {
      const missing = cycle.stages.find(
        (stage) =>
          stage.startDate <= now &&
          !stages.some((item) => item.key === stage.key),
      );
      if (missing)
        return conflict(
          `${missing.name} has already opened and cannot be removed`,
        );
      const reopened = cycle.stages.find(
        (stage) =>
          stage.startDate <= now &&
          stages.find((item) => item.key === stage.key)!.startDate > now,
      );
      if (reopened)
        return conflict(
          `${reopened.name} has already opened. Only its end date can move.`,
        );
    }
    const saved = await this.cycles.update(
      actor.organizationId,
      { _id: id, status: cycle.status },
      { stages },
    );
    if (!saved)
      return conflict(
        'This cycle has just been changed. Reload it and try again.',
      );
    await this.log(actor, saved, {
      event: 'stages_changed',
      title: 'Stage dates changed',
    });
    return saved.stages;
  }

  async publish(actor: Actor, id: string, now = new Date()) {
    const cycle = await this.require(actor.organizationId, id);
    if (cycle.status !== 'draft')
      return conflict('Only a draft can be published');
    const problem = stageProblem(cycle.stages);
    if (problem) return badRequest(problem);
    if (endOfDay(cycle.stages.at(-1)!.endDate) < now)
      return badRequest('Every stage is in the past. Change the dates first.');

    const [live, directory] = await Promise.all([
      this.settings.get(actor.organizationId),
      this.people.directory(actor.organizationId, now),
    ]);
    const { included } = resolveParticipants(directory, cycle, now);
    if (!included.length)
      return badRequest(
        'No one is eligible to take part. Check who the cycle covers.',
      );

    const settings: Settings = {
      ...live,
      ratings: { ...live.ratings, bands: cycle.bands, weights: cycle.weights },
      workflow: {
        ...live.workflow,
        selfAssessment: stageOf(cycle, STAGE.SELF)
          ? live.workflow.selfAssessment
          : 'off',
      },
    };
    const published = await this.cycles.update(
      actor.organizationId,
      { _id: id, status: 'draft' },
      { status: 'active', settings, publishedAt: now },
    );
    if (!published) return conflict('Only a draft can be published');
    try {
      await this.enrol(published, directory, included);
    } catch (error) {
      await this.appraisals.remove(actor.organizationId, { cycleId: id });
      await this.cycles.update(
        actor.organizationId,
        { _id: id },
        { status: 'draft', settings: null, publishedAt: null },
      );
      throw error;
    }

    await this.log(actor, published, {
      event: 'cycle_published',
      title: 'Cycle published',
      detail: `${included.length} participants`,
    });
    if (live.notifications.cycleOpened) {
      await this.notify.send(actor, included, {
        title: `${published.name} has started`,
        message: `You are taking part in ${published.name}. The first stage is ${published.stages[0]!.name}, due ${published.stages[0]!.endDate.toDateString()}.`,
        entityId: id,
        design: (options) => {
          const [first] = published.stages;
          const dates = (key: string) => {
            const stage = stageOf(published, key);
            return (
              stage &&
              `${longDate(stage.startDate)} to ${longDate(stage.endDate)}`
            );
          };
          return buildEmail(
            'AP-01',
            {
              cycle: published.name,
              self_dates: dates(STAGE.SELF),
              manager_dates: dates(STAGE.MANAGER),
              result_date: stageOf(published, STAGE.RESULTS)?.startDate,
            },
            {
              ...options,
              extra:
                first!.key === STAGE.SELF
                  ? []
                  : [
                      `The first stage is ${first!.name}, due ${longDate(first!.endDate)}.`,
                    ],
            },
          );
        },
      });
    }
    return { ...published, participantCount: included.length };
  }

  // ---- Changing state ----

  pause(actor: Actor, id: string, reason: string) {
    return this.move(
      actor,
      id,
      ['active'],
      { status: 'paused', pauseReason: reason },
      'paused',
      reason,
    );
  }

  resume(actor: Actor, id: string) {
    return this.move(
      actor,
      id,
      ['paused'],
      { status: 'active', pauseReason: null },
      'resumed',
    );
  }

  async archive(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    if (!['draft', 'completed', 'cancelled'].includes(cycle.status)) {
      return conflict(
        'Only a draft, completed or cancelled cycle can be archived',
      );
    }
    return this.move(
      actor,
      id,
      [cycle.status],
      { status: 'archived', statusBeforeArchive: cycle.status },
      'archived',
    );
  }

  async restore(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    return this.move(
      actor,
      id,
      ['archived'],
      {
        status: cycle.statusBeforeArchive ?? 'draft',
        statusBeforeArchive: null,
      },
      'restored',
    );
  }

  async cancel(
    actor: Actor,
    id: string,
    body: { confirmName: string; reason: string },
  ) {
    const cycle = await this.require(actor.organizationId, id);
    if (body.confirmName.trim() !== cycle.name)
      return badRequest('Type the name of the cycle exactly to cancel it');
    if (
      cycle.release?.managersToldAt ||
      (cycle.release && cycle.release.managersAt <= new Date())
    ) {
      return conflict(
        'Results are already out, so this cycle can no longer be cancelled',
      );
    }
    const saved = await this.move(
      actor,
      id,
      ['active', 'paused'],
      { status: 'cancelled', cancelReason: body.reason, release: null },
      'cancelled',
      body.reason,
    );
    const directory = await this.people.directory(actor.organizationId);
    const people = await this.appraisals.find(
      actor.organizationId,
      { cycleId: id },
      { select: 'person' },
    );
    await this.notify.send(
      actor,
      people.map((item) => directory.get(item.person.id)),
      {
        title: `${cycle.name} was cancelled`,
        message: `${cycle.name} was cancelled. You have nothing more to do for it.`,
        entityId: id,
      },
    );
    return saved;
  }

  async duplicate(actor: Actor, id: string, body: any) {
    const source = await this.require(actor.organizationId, id);
    const start: Date =
      body.firstStageStart ??
      new Date(
        body.periodStart.getTime() +
          (source.stages[0]!.startDate.getTime() -
            source.periodStart.getTime()),
      );
    const copy = await this.cycles.create(actor.organizationId, {
      name: body.name,
      description: source.description,
      type: source.type,
      framework: source.framework,
      periodStart: body.periodStart,
      periodEnd: body.periodEnd,
      stages: shiftStages(source.stages, start),
      participation: source.participation,
      bands: source.bands,
      weights: source.weights,
      createdById: actor.id,
      createdByName: actor.name,
    });
    await this.log(actor, copy, {
      event: 'cycle_created',
      title: 'Cycle created',
      detail: `Copied from ${source.name}`,
    });
    return copy;
  }

  async export(actor: Actor, id: string, request: ExportRequest) {
    const cycle = await this.require(actor.organizationId, id);
    const settings = await this.settingsOf(cycle);
    await this.exports.allow(actor, settings, request, {
      entity: ActivityEntity.CYCLE,
      entityId: id,
      cycleId: id,
      what: 'Cycle',
    });
    const appraisals = await this.appraisals.find(
      actor.organizationId,
      { cycleId: id },
      { sort: { 'person.name': 1 } },
    );
    const columns = [
      'employee',
      'job_title',
      'department',
      'manager',
      'second_reviewer',
      'status',
    ];
    if (request.includeRestricted)
      columns.push('score', 'band', 'final_band', 'recommendations');
    return toCsv(
      cycle.name,
      appraisals.map((item) => ({
        employee: item.person.name,
        job_title: item.person.jobTitle,
        department: item.person.department,
        manager: item.managerName,
        second_reviewer: item.secondReviewerName,
        status: item.status,
        score: item.scores?.overall,
        band: item.band,
        final_band: item.finalBand,
        recommendations: item.manager?.recommendations?.join('; '),
      })),
      columns,
    );
  }

  // ---- Participants ----

  async previewParticipants(
    actor: Actor,
    body: Pick<Cycle, 'type' | 'participation'>,
  ) {
    const directory = await this.people.directory(actor.organizationId);
    const { included, excluded } = resolveParticipants(directory, body);
    return {
      count: included.length,
      included: included.map(personRef),
      excluded: excluded.map(({ person, reason }) => ({
        ...personRef(person),
        reason,
      })),
      withoutManager: included
        .filter((person) => !person.managerId)
        .map(personRef),
    };
  }

  async listParticipants(
    actor: Actor,
    query: Paging & {
      cycleId: string;
      departmentId?: string;
      managerId?: string;
      status?: string;
    },
  ) {
    const cycle = await this.require(actor.organizationId, query.cycleId);
    if (cycle.status === 'draft') {
      const directory = await this.people.directory(actor.organizationId);
      const people = resolveParticipants(directory, cycle).included.filter(
        (person) =>
          matches(
            query.search,
            person.name,
            person.jobTitle,
            person.department,
          ) &&
          (!query.departmentId || person.departmentId === query.departmentId) &&
          (!query.managerId || person.managerId === query.managerId),
      );
      return paginate(
        people.map((person) => ({
          person: personRef(person),
          managerId: person.managerId,
          managerName: person.managerName,
          secondReviewerName:
            secondReviewerFor(directory, person)?.name ?? null,
          status: 'not_started',
        })),
        query.page,
        query.limit,
      );
    }
    const where: Record<string, any> = { cycleId: query.cycleId };
    if (query.departmentId) where['person.departmentId'] = query.departmentId;
    if (query.managerId) where.managerId = query.managerId;
    if (query.status) where.status = query.status;
    if (query.search)
      where['person.name'] = new RegExp(escapeRegex(query.search), 'i');
    const [items, total] = await Promise.all([
      this.appraisals.find(actor.organizationId, where, {
        sort: { 'person.name': 1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
        select:
          'person managerId managerName secondReviewerId secondReviewerName status dueDates exemptReason',
      }),
      this.appraisals.count(actor.organizationId, where),
    ]);
    return { items, meta: meta(total, query.page, query.limit) };
  }

  async updateParticipants(
    actor: Actor,
    id: string,
    body: { addIds: string[]; removeIds: string[]; reason: string | null },
    now = new Date(),
  ) {
    const cycle = await this.require(actor.organizationId, id);
    if (!['draft', 'active', 'paused'].includes(cycle.status))
      return conflict(`This cycle is ${cycle.status}`);
    const directory = await this.people.directory(actor.organizationId, now);
    const add = body.addIds.map(
      (personId) => directory.requireEmployee(personId).id,
    );
    const remove = body.removeIds.map(
      (personId) => directory.require(personId).id,
    );
    if (add.some((personId) => remove.includes(personId)))
      return badRequest('Someone is on both lists');

    const participation = {
      ...cycle.participation,
      addedIds: [...new Set([...cycle.participation.addedIds, ...add])].filter(
        (item) => !remove.includes(item),
      ),
      removedIds: [
        ...new Set([...cycle.participation.removedIds, ...remove]),
      ].filter((item) => !add.includes(item)),
    };
    const { included, excluded } = resolveParticipants(
      directory,
      { type: cycle.type, participation },
      now,
    );
    const refused = add.filter(
      (personId) => !included.some((person) => person.id === personId),
    );
    if (refused.length) {
      const names = refused.map((personId) => {
        const why =
          excluded.find((item) => item.person.id === personId)?.reason ??
          'not_on_probation';
        return `${directory.get(personId)!.name} (${why.replace(/_/g, ' ')})`;
      });
      return badRequest(`These people cannot take part: ${names.join(', ')}`);
    }

    if (cycle.status !== 'draft') {
      if (hasOpened(cycle, STAGE.CALIBRATION, now))
        return conflict('Participants are fixed once calibration opens');
      const leaving = await this.appraisals.find(actor.organizationId, {
        cycleId: id,
        'person.id': { $in: remove },
      });
      const started = leaving.filter((item) => item.self || item.manager);
      if (started.length) {
        return conflict(
          `${started.map((item) => item.person.name).join(', ')} already started. Exempt them instead.`,
        );
      }
      await this.appraisals.remove(actor.organizationId, {
        cycleId: id,
        'person.id': { $in: remove },
        self: null,
        manager: null,
      });
      const current = await this.appraisals.find(
        actor.organizationId,
        { cycleId: id, 'person.id': { $in: add } },
        { select: 'person' },
      );
      const joining = add.filter(
        (personId) => !current.some((item) => item.person.id === personId),
      );
      await this.enrol(
        cycle,
        directory,
        joining.map((personId) => directory.get(personId)!),
      );
    }
    await this.cycles.update(
      actor.organizationId,
      { _id: id },
      { participation },
    );
    await this.log(actor, cycle, {
      event: 'participants_changed',
      title: 'Participants changed',
      detail: [`${add.length} added, ${remove.length} removed`, body.reason]
        .filter(Boolean)
        .join('. '),
    });
    return { added: add.length, removed: remove.length };
  }

  // ---- Second reviewers ----

  async missingReviewers(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    const settings = await this.settingsOf(cycle);
    if (settings.workflow.secondReviewer === 'none')
      return { usesSecondReviewers: false, items: [], options: [] };
    const directory = await this.people.directory(actor.organizationId);
    const items = await this.appraisals.find(
      actor.organizationId,
      { cycleId: id, secondReviewerId: null, status: { $ne: 'exempt' } },
      { sort: { 'person.name': 1 }, select: 'person managerId managerName' },
    );
    const heads = [
      ...new Set(directory.departments.map((item) => item.headId)),
    ].flatMap((headId) => {
      const head = directory.get(headId);
      return head ? [personRef(head)] : [];
    });
    return { usesSecondReviewers: true, items, options: heads };
  }

  async assignReviewers(
    actor: Actor,
    id: string,
    assignments: { employeeId: string; secondReviewerId: string }[],
  ) {
    const cycle = await this.requireOpen(actor.organizationId, id);
    const settings = await this.settingsOf(cycle);
    if (settings.workflow.secondReviewer === 'none')
      return badRequest('This cycle has no second reviewers');
    const directory = await this.people.directory(actor.organizationId);
    const pairs = assignments.map((item) => {
      const person = directory.require(item.employeeId, 'employee');
      const reviewer = directory.require(
        item.secondReviewerId,
        'second reviewer',
      );
      if (!canSecondReview(directory, person, reviewer)) {
        return badRequest(
          `${reviewer.name} cannot be second reviewer for ${person.name}. Choose a head of department who is not their line manager.`,
        );
      }
      return { person, reviewer };
    });

    let assigned = 0;
    for (const { person, reviewer } of pairs) {
      const saved = await this.appraisals.update(
        actor.organizationId,
        {
          cycleId: id,
          'person.id': person.id,
          // The manager may have changed since the cycle was published.
          managerId: { $ne: reviewer.id },
          status: {
            $in: [
              'self_assessment',
              'manager_review',
              'second_review',
              'on_hold',
            ],
          },
        },
        { secondReviewerId: reviewer.id, secondReviewerName: reviewer.name },
      );
      if (!saved) continue;
      assigned += 1;
      await this.log(actor, cycle, {
        event: 'second_reviewer_assigned',
        title: 'Second reviewer assigned',
        detail: reviewer.name,
        affectedId: person.id,
        affectedName: person.name,
      });
    }
    return { assigned, skipped: pairs.length - assigned };
  }

  // ---- Reminders and messages ----

  async previewReminder(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    const stage = currentStage(cycle);
    if (!stage) return { stage: null, people: [] };
    const ids = await this.outstanding(cycle, stage.key);
    const directory = await this.people.directory(actor.organizationId);
    return {
      stage: { key: stage.key, name: stage.name, endDate: stage.endDate },
      people: ids
        .flatMap((personId) => directory.get(personId) ?? [])
        .map(personRef),
      message: this.reminderText(cycle, stage.name, stage.endDate),
    };
  }

  async sendReminder(
    actor: Actor,
    id: string,
    body: { personIds?: string[]; message: string | null; email: boolean },
  ) {
    const cycle = await this.requireOpen(actor.organizationId, id);
    const stage =
      currentStage(cycle) ?? conflict('The first stage has not opened yet');
    const directory = await this.people.directory(actor.organizationId);
    // Anyone who finished the stage since the list was opened is left out.
    const appraisals = await this.appraisals.find(actor.organizationId, {
      cycleId: id,
    });
    const waiting = await this.outstanding(cycle, stage.key, appraisals);
    const chosen = body.personIds
      ? waiting.filter((personId) => body.personIds!.includes(personId))
      : waiting;
    const people = chosen.flatMap((personId) => directory.get(personId) ?? []);
    const sent = await this.notify.remind(actor, `cycle:${id}`, people, {
      title: `Reminder: ${stage.name}`,
      message:
        body.message ?? this.reminderText(cycle, stage.name, stage.endDate),
      entityId: id,
      email: body.email,
      design: this.reminderEmail(cycle, stage, appraisals, body.message),
    });
    await this.log(actor, cycle, {
      event: 'reminder_sent',
      title: 'Reminder sent',
      detail: `${sent.length} people, ${stage.name}`,
    });
    return {
      sent: sent.length,
      alreadyFinished: body.personIds
        ? body.personIds.length - chosen.length
        : 0,
      remindedToday: people.length - sent.length,
    };
  }

  async message(
    actor: Actor,
    id: string,
    body: {
      audience: string;
      subject: string;
      message: string;
      email: boolean;
    },
  ) {
    const cycle = await this.require(actor.organizationId, id);
    if (cycle.status === 'draft')
      return conflict('Publish the cycle before messaging its participants');
    const [appraisals, directory] = await Promise.all([
      this.appraisals.find(
        actor.organizationId,
        { cycleId: id, status: { $ne: 'exempt' } },
        { select: 'person managerId secondReviewerId' },
      ),
      this.people.directory(actor.organizationId),
    ]);
    const groups: Record<string, (string | null)[]> = {
      participants: appraisals.map((item) => item.person.id),
      managers: appraisals.map((item) => item.managerId),
      second_reviewers: appraisals.map((item) => item.secondReviewerId),
    };
    const ids =
      body.audience === 'everyone'
        ? Object.values(groups).flat()
        : groups[body.audience]!;
    const people = [...new Set(ids)].flatMap(
      (personId) => directory.get(personId) ?? [],
    );
    await this.notify.send(actor, people, {
      title: body.subject,
      message: body.message,
      entityId: id,
      email: body.email,
    });
    await this.log(actor, cycle, {
      event: 'message_sent',
      title: 'Message sent',
      detail: `${body.subject} (${people.length} people)`,
    });
    return { sent: people.length };
  }

  async listActivity(actor: Actor, query: ActivityQuery & { cycleId: string }) {
    await this.require(actor.organizationId, query.cycleId);
    return this.activity.list(
      actor,
      { entity: ActivityEntity.CYCLE, cycleId: query.cycleId },
      query,
    );
  }

  // ---- Jobs ----

  /** People who become eligible before the first stage opens join by themselves. */
  async addJoiners(now: Date): Promise<void> {
    const cycles = await this.cycles.findAcrossOrganizations({
      status: 'active',
      'stages.0.startDate': { $gt: now },
    });
    for (const cycle of cycles) {
      const directory = await this.people.directory(cycle.organizationId, now);
      const current = await this.appraisals.find(
        cycle.organizationId,
        { cycleId: String(cycle._id) },
        { select: 'person' },
      );
      const known = new Set(current.map((item) => item.person.id));
      const joining = resolveParticipants(
        directory,
        cycle,
        now,
      ).included.filter((person) => !known.has(person.id));
      if (!joining.length) continue;
      await this.enrol(cycle, directory, joining);
      await this.log(cycle.organizationId, cycle, {
        event: 'participants_changed',
        title: 'New joiners added',
        detail: joining.map((person) => person.name).join(', '),
      });
    }
  }

  async sendDueReminders(now: Date): Promise<void> {
    for (const cycle of await this.cycles.findAcrossOrganizations({
      status: 'active',
    })) {
      const stage = currentStage(cycle, now);
      const settings = await this.settingsOf(cycle);
      if (!stage || !settings.notifications.stageDeadline) continue;
      const daysLeft = daysBetween(now, endOfDay(stage.endDate));
      const early = {
        on_day: 0,
        three_days_then_on_day: 3,
        seven_days_then_on_day: 7,
      }[settings.general.appraisals.reminders as string];
      const { overdueHandling } = settings.workflow;
      const remindToday =
        daysLeft === 0 ||
        daysLeft === early ||
        (daysLeft === -1 && overdueHandling !== 'escalate');
      const escalateToday =
        (overdueHandling === 'remind_then_escalate' && daysLeft === -4) ||
        (overdueHandling === 'escalate' && daysLeft === -1);
      if (!remindToday && !escalateToday) continue;

      const directory = await this.people.directory(cycle.organizationId, now);
      const appraisals = await this.appraisals.find(cycle.organizationId, {
        cycleId: String(cycle._id),
      });
      const waiting = (
        await this.outstanding(cycle, stage.key, appraisals)
      ).flatMap((personId) => directory.get(personId) ?? []);
      if (remindToday) {
        await this.notify.remind(
          cycle.organizationId,
          `cycle:${String(cycle._id)}`,
          waiting,
          {
            title: `Reminder: ${stage.name}`,
            message: this.reminderText(cycle, stage.name, stage.endDate),
            entityId: cycle._id,
            design: this.reminderEmail(cycle, stage, appraisals, null, now),
          },
          undefined,
          now,
        );
      }
      if (escalateToday) {
        const late = new Map<string, Person[]>();
        for (const person of waiting) {
          const headId = directory.department(person.departmentId)?.headId;
          if (headId && headId !== person.id)
            late.set(headId, [...(late.get(headId) ?? []), person]);
        }
        for (const [headId, people] of late) {
          await this.notify.remind(
            cycle.organizationId,
            `escalate:${String(cycle._id)}:${stage.key}`,
            [directory.get(headId)!],
            {
              title: `${stage.name} is overdue in your department`,
              message: `Still waiting on: ${people.map((person) => person.name).join(', ')}.`,
              entityId: cycle._id,
            },
            undefined,
            now,
          );
        }
      }
    }
  }

  // ---- Inside ----

  /** The ids of the people a stage is still waiting on. */
  async outstanding(
    cycle: StoredCycle,
    stageKey: string,
    loaded?: StoredAppraisal[],
  ): Promise<string[]> {
    const cycleId = String(cycle._id);
    const all =
      loaded ?? (await this.appraisals.find(cycle.organizationId, { cycleId }));
    const taking = all.filter(
      (item) => !['exempt', 'on_hold'].includes(item.status),
    );
    const unique = (ids: (string | null)[]) => [
      ...new Set(ids.filter((id): id is string => Boolean(id))),
    ];

    if (stageKey === STAGE.GOALS) {
      const goals = await this.goals.find(
        cycle.organizationId,
        { cycleId, level: 'employee' },
        { select: 'owner status' },
      );
      const agreed = new Set(
        goals
          .filter((goal) => goal.status === 'active')
          .map((goal) => goal.owner?.id),
      );
      const pending = new Set(
        goals
          .filter((goal) => goal.status === 'pending_approval')
          .map((goal) => goal.owner?.id),
      );
      return unique(
        all
          .filter(
            (item) => item.status !== 'exempt' && !agreed.has(item.person.id),
          )
          .map((item) =>
            pending.has(item.person.id) ? item.managerId : item.person.id,
          ),
      );
    }
    if (stageKey === STAGE.SELF) {
      return unique(
        taking
          .filter((item) => item.status === 'self_assessment')
          .map((item) => item.person.id),
      );
    }
    if (stageKey === STAGE.MANAGER) {
      return unique([
        ...taking
          .filter(
            (item) =>
              ['self_assessment', 'manager_review'].includes(item.status) &&
              !item.manager?.submittedAt,
          )
          .map((item) => item.managerId),
        ...taking
          .filter((item) => item.status === 'second_review')
          .map((item) => item.secondReviewerId),
      ]);
    }
    // Panels and the committee are chased from their calibration sessions.
    return [];
  }

  private async enrol(
    cycle: StoredCycle,
    directory: Directory,
    people: Person[],
  ): Promise<void> {
    if (!people.length) return;
    const settings = await this.settingsOf(cycle);
    const previous = await this.previousBands(
      cycle,
      people.map((person) => person.id),
    );
    await this.appraisals.createMany(
      cycle.organizationId,
      people.map((person) => {
        const reviewer =
          settings.workflow.secondReviewer === 'none'
            ? null
            : secondReviewerFor(directory, person);
        return {
          cycleId: String(cycle._id),
          person: personRef(person),
          managerId: person.managerId,
          managerName: person.managerName,
          secondReviewerId: reviewer?.id ?? null,
          secondReviewerName: reviewer?.name ?? null,
          status:
            settings.workflow.selfAssessment === 'off'
              ? ('manager_review' as const)
              : ('self_assessment' as const),
          previousBand: previous.get(person.id) ?? null,
        };
      }),
    );
    if (settings.general.objectives.carryOver)
      await this.carryGoalsOver(cycle, settings, people);
  }

  /** Copies unfinished goals from the last cycle as drafts, with no progress. */
  private async carryGoalsOver(
    cycle: StoredCycle,
    settings: Settings,
    people: Person[],
  ): Promise<void> {
    const last = await this.lastCompleted(cycle);
    if (!last || last.framework !== cycle.framework) return;
    const goals = await this.goals.find(cycle.organizationId, {
      cycleId: String(last._id),
      level: 'employee',
      status: 'active',
      'owner.id': { $in: people.map((person) => person.id) },
    });
    await this.goals.createMany(
      cycle.organizationId,
      goals
        .filter((goal) => (goalProgress(goal, settings) ?? 0) < 100)
        .map(
          ({ _id, createdAt: _createdAt, updatedAt: _updatedAt, ...goal }) => ({
            ...goal,
            cycleId: String(cycle._id),
            status: 'draft' as const,
            parentId: null,
            actual: null,
            startDate: null,
            endDate: null,
            lastCheckInAt: null,
            keyResults: goal.keyResults.map((item) => ({
              ...item,
              start: item.current,
              confidence: 'not_set' as const,
            })),
          }),
        ),
    );
  }

  private lastCompleted(cycle: StoredCycle): Promise<StoredCycle | null> {
    return this.cycles.findOne(
      cycle.organizationId,
      { _id: { $ne: cycle._id }, type: cycle.type, status: 'completed' },
      { periodEnd: -1 },
    );
  }

  private async previousBands(
    cycle: StoredCycle,
    personIds: string[],
  ): Promise<Map<string, string>> {
    const last = await this.lastCompleted(cycle);
    if (!last) return new Map();
    const items = await this.appraisals.find(
      cycle.organizationId,
      {
        cycleId: String(last._id),
        'person.id': { $in: personIds },
        finalBand: { $ne: null },
      },
      { select: 'person finalBand' },
    );
    return new Map(items.map((item) => [item.person.id, item.finalBand!]));
  }

  private async rescore(cycle: StoredCycle): Promise<void> {
    const cycleId = String(cycle._id);
    if (cycle.settings) {
      await this.cycles.update(
        cycle.organizationId,
        { _id: cycle._id },
        { 'settings.ratings.weights': cycle.weights },
      );
    }
    const items = await this.appraisals.find(cycle.organizationId, {
      cycleId,
      scores: { $ne: null },
    });
    for (const item of items) {
      const overall = overallScore(item.scores!, cycle.weights);
      const self = item.selfScores
        ? overallScore(
            { ...item.selfScores },
            { ...cycle.weights, leadership: 0 },
          )
        : null;
      await this.appraisals.update(
        cycle.organizationId,
        { _id: item._id, updatedAt: item.updatedAt },
        {
          'scores.overall': overall,
          band: bandFor(overall, cycle.bands)?.key ?? null,
          ...(item.selfScores ? { 'selfScores.overall': self } : {}),
        },
      );
    }
  }

  private async checkParticipation(
    organizationId: string,
    participation: Cycle['participation'],
  ): Promise<void> {
    if (!participation.departmentIds.length) return;
    const directory = await this.people.directory(organizationId);
    if (participation.departmentIds.some((id) => !directory.department(id)))
      badRequest('Choose departments from the list');
  }

  private async move(
    actor: Actor,
    id: string,
    from: CycleStatus[],
    change: Record<string, unknown>,
    verb: string,
    detail: string | null = null,
  ) {
    const cycle = await this.require(actor.organizationId, id);
    const saved = await this.cycles.update(
      actor.organizationId,
      { _id: id, status: { $in: from } },
      change,
    );
    if (!saved)
      return conflict(`This cycle is ${cycle.status}, so it cannot be ${verb}`);
    await this.log(actor, saved, {
      event: `cycle_${verb}`,
      title: `Cycle ${verb}`,
      detail,
    });
    return saved;
  }

  /** The designed reminder for a stage; other stages use the plain message. */
  private reminderEmail(
    cycle: StoredCycle,
    stage: CycleStage,
    appraisals: StoredAppraisal[],
    note: string | null,
    now = new Date(),
  ): Message['design'] {
    const daysLeft = daysBetween(now, endOfDay(stage.endDate));
    if (stage.key === STAGE.SELF && !note && daysLeft > 0)
      return (options) =>
        buildEmail(
          'AP-03',
          {
            days_left: daysLeft,
            due_date: stage.endDate,
            answers_left: null,
          },
          options,
        );
    if (stage.key !== STAGE.MANAGER) return undefined;
    return (options, person) => {
      const open = appraisals.filter(
        (item) =>
          item.managerId === person.id &&
          ['self_assessment', 'manager_review'].includes(item.status) &&
          !item.manager?.submittedAt,
      );
      // A second reviewer is waited on too, but not for these reviews.
      if (!open.length) return null;
      const started = open.filter((item) => item.manager).length;
      return buildEmail(
        'AP-06',
        {
          reviews_left: open.length,
          due_date: stage.endDate,
          admin_note:
            note ?? this.reminderText(cycle, stage.name, stage.endDate),
          not_opened: open.length - started,
          started,
        },
        options,
      );
    };
  }

  private reminderText(cycle: Cycle, stage: string, due: Date): string {
    const late = endOfDay(due) < new Date();
    return `${stage} for ${cycle.name} ${late ? 'was' : 'is'} due ${due.toDateString()}. Please complete your part.`;
  }

  private summary(cycle: StoredCycle) {
    const {
      settings: _settings,
      participation: _participation,
      ...rest
    } = cycle;
    return { ...rest, currentStage: currentStage(cycle) };
  }

  private progress(appraisals: Pick<Appraisal, 'status'>[]) {
    const count = (...statuses: string[]) =>
      appraisals.filter((item) => statuses.includes(item.status)).length;
    const taking = appraisals.length - count('exempt');
    return {
      participantCount: taking,
      exemptCount: count('exempt'),
      reviewsSubmitted: count(...SUBMITTED),
      reviewsPercent: share(count(...SUBMITTED), taking),
    };
  }

  private byDepartment(appraisals: StoredAppraisal[]) {
    const groups = new Map<string, StoredAppraisal[]>();
    for (const item of appraisals) {
      const name = item.person.department ?? 'No department';
      groups.set(name, [...(groups.get(name) ?? []), item]);
    }
    return [...groups].map(([department, items]) => ({
      department,
      ...this.progress(items),
    }));
  }

  private log(
    actor: Actor | string,
    cycle: StoredCycle,
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.CYCLE,
      entityId: cycle._id,
      cycleId: String(cycle._id),
      ...entry,
    });
  }

  /** Refuses people with no part in the cycle; admins always pass. */
  async assertCanSee(actor: Actor, id: string): Promise<void> {
    if (canReadAll(actor)) return;
    const part = await this.appraisals.count(actor.organizationId, {
      cycleId: id,
      $or: [
        { 'person.id': actor.id },
        { managerId: actor.id },
        { secondReviewerId: actor.id },
        ...departmentClause(actor),
      ],
    });
    if (!part) forbidden('You are not part of this cycle');
  }
}
