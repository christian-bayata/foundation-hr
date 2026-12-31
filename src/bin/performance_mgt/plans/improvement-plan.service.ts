import { Injectable, OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { buildEmail } from '../../../email/email';
import { PerformanceSettingsService } from '../settings/settings.service';
import {
  Actor,
  canReadAll,
  canReadPerson,
  departmentClause,
} from '../shared/access/actor';
import { ExportRequest, ExportService } from '../shared/access/export.service';
import { ActivityEntity } from '../shared/activity/activity.schema';
import {
  ActivityQuery,
  ActivityService,
} from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { NotifyService } from '../shared/notify/notify.service';
import type { Message } from '../shared/notify/notify.service';
import { PeopleService, personRef } from '../shared/people/people.service';
import { isDuplicateKey, Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import {
  addDays,
  DAY_MS,
  matches,
  paginate,
  toCsv,
} from '../shared/util/format';
import type { Paging } from '../shared/util/validation';
import {
  addWorkingDays,
  isFairer,
  openingGaps,
  outcomeOf,
} from './improvement-plan.rules';
import type {
  ImprovementPlan,
  PlanArea,
  PlanCheckIn,
  PlanStatus,
  PlanSupport,
} from './improvement-plan.schema';
import { PlanRequest, PlanRequestRepository } from './plan-request.schema';
import { ImprovementPlanRepository } from './plan.repository';

type StoredPlan = Stored<ImprovementPlan>;
const newId = () => new Types.ObjectId().toString();
const LIVE: PlanStatus[] = ['awaiting_acknowledgement', 'active', 'paused'];

@Injectable()
export class ImprovementPlanService implements OnModuleInit {
  constructor(
    private readonly plans: ImprovementPlanRepository,
    private readonly requests: PlanRequestRepository,
    private readonly settings: PerformanceSettingsService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('improvement-plans', (now) => this.chaseLate(now));
  }

  // ---- Requests ----

  async listRequests(actor: Actor, query: Paging & { status?: string }) {
    const where: Record<string, any> = query.status
      ? { status: query.status }
      : {};
    if (!canReadAll(actor))
      where.$or = [{ requestedById: actor.id }, ...departmentClause(actor)];
    where['person.id'] = { $ne: actor.id };
    const items = await this.requests.find(actor.organizationId, where, {
      sort: { createdAt: -1 },
    });
    return paginate(
      items.filter((item) =>
        matches(query.search, item.person.name, item.requestedByName),
      ),
      query.page,
      query.limit,
    );
  }

  async addRequest(actor: Actor, body: { employeeId: string; reason: string }) {
    const directory = await this.people.directory(actor.organizationId);
    const person = directory.requireEmployee(body.employeeId);
    if (
      person.id === actor.id ||
      (person.managerId !== actor.id && !actor.isAdmin)
    ) {
      return forbidden('You can only ask for a plan for someone you manage');
    }
    if (
      await this.plans.count(actor.organizationId, {
        'person.id': person.id,
        live: true,
      })
    ) {
      return conflict(`${person.name} already has an open plan`);
    }
    try {
      const request = await this.requests.create(actor.organizationId, {
        person: personRef(person),
        reason: body.reason,
        requestedById: actor.id,
        requestedByName: actor.name,
      });
      await this.log(
        actor,
        request,
        'plan_requested',
        'Improvement plan requested',
      );
      return request;
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict(`There is already a request for ${person.name}`);
      throw error;
    }
  }

  async withdrawRequest(actor: Actor, id: string) {
    const request = await this.requireRequest(actor, id);
    if (request.requestedById !== actor.id)
      return forbidden('Only the person who asked can withdraw a request');
    return this.decideRequest(
      actor,
      request,
      { status: 'withdrawn' },
      'withdrawn',
    );
  }

  async declineRequest(actor: Actor, id: string, reason: string) {
    const request = await this.requireRequest(actor, id);
    const saved = await this.decideRequest(
      actor,
      request,
      { status: 'declined', declineReason: reason },
      'declined',
      reason,
    );
    await this.tell(
      actor,
      [request.requestedById],
      `Your plan request for ${request.person.name} was declined`,
      reason,
      id,
      (options) =>
        buildEmail('PP-07', { request_id: 'your plan request' }, options),
    );
    return saved;
  }

  /** Approves a request and starts the plan as a draft. */
  async approveRequest(actor: Actor, id: string) {
    const request = await this.requireRequest(actor, id);
    if (request.status !== 'pending')
      return conflict(`This request was already ${request.status}`);
    return this.add(actor, { requestId: id, areas: [], support: [] });
  }

  // ---- Reading ----

  async list(
    actor: Actor,
    query: Paging & {
      status?: string;
      managerId?: string;
      departmentId?: string;
    },
    now = new Date(),
  ) {
    const where: Record<string, any> = {};
    if (query.status && query.status !== 'overdue') where.status = query.status;
    if (query.managerId) where.managerId = query.managerId;
    if (query.departmentId) where['person.departmentId'] = query.departmentId;
    const plans = await this.plans.find(actor.organizationId, where, {
      sort: { createdAt: -1 },
    });
    const rows = plans
      .filter((plan) => this.canRead(actor, plan))
      .filter((plan) =>
        matches(query.search, plan.person.name, plan.managerName),
      )
      .map((plan) => this.view(actor, plan, now))
      .filter(
        (plan) =>
          query.status !== 'overdue' ||
          plan.checkInOverdue ||
          plan.acknowledgementOverdue ||
          plan.pastEnd,
      );
    return paginate(rows, query.page, query.limit);
  }

  async retrieve(actor: Actor, id: string) {
    return this.view(actor, await this.loadToRead(actor, id), new Date());
  }

  async listActivity(actor: Actor, query: ActivityQuery & { planId: string }) {
    await this.loadToRead(actor, query.planId);
    return this.activity.list(
      actor,
      { entity: ActivityEntity.IMPROVEMENT_PLAN, entityId: query.planId },
      query,
    );
  }

  async export(actor: Actor, request: ExportRequest) {
    await this.exports.allow(
      actor,
      await this.settings.get(actor.organizationId),
      request,
      {
        entity: ActivityEntity.IMPROVEMENT_PLAN,
        entityId: 'all',
        what: 'Improvement plans',
      },
    );
    const plans = await this.plans.find(
      actor.organizationId,
      {
        status: { $nin: ['draft', 'cancelled'] },
        'person.id': { $ne: actor.id },
      },
      { sort: { startDate: -1 } },
    );
    const columns = [
      'employee',
      'department',
      'manager',
      'status',
      'start',
      'end',
      'check_ins',
      'outcome',
    ];
    if (request.includeRestricted) columns.push('reason', 'closing_note');
    return toCsv(
      'improvement-plans',
      plans.map((plan) => ({
        employee: plan.person.name,
        department: plan.person.department,
        manager: plan.managerName,
        status: plan.status,
        start: plan.startDate,
        end: plan.endDate,
        check_ins: plan.checkIns.length,
        outcome: plan.outcome,
        reason: plan.reason,
        closing_note: plan.closingNote,
      })),
      columns,
    );
  }

  // ---- Setting up ----

  async add(
    actor: Actor,
    body: {
      employeeId?: string;
      requestId?: string;
      managerId?: string;
      reason?: string;
      areas: Partial<PlanArea>[];
      support: Partial<PlanSupport>[];
      lengthDays?: number;
    },
  ) {
    const { improvementPlans } = await this.settings.get(actor.organizationId);
    const request = body.requestId
      ? await this.requireRequest(actor, body.requestId)
      : null;
    if (request && request.status !== 'pending')
      return conflict(`This request was already ${request.status}`);
    const directory = await this.people.directory(actor.organizationId);
    const person = directory.requireEmployee(
      request?.person.id ?? body.employeeId!,
    );
    if (person.id === actor.id)
      return forbidden('You cannot write your own improvement plan');
    if (
      await this.plans.count(actor.organizationId, {
        'person.id': person.id,
        status: { $in: ['draft', ...LIVE] },
      })
    ) {
      return conflict(`${person.name} already has a plan`);
    }
    const manager = directory.get(body.managerId ?? person.managerId);
    const planId = new Types.ObjectId();
    // The request is claimed first, so two admins cannot both approve it.
    if (request)
      await this.decideRequest(
        actor,
        request,
        { status: 'approved', planId: String(planId) },
        'approved',
      );
    const plan = await this.plans.create(actor.organizationId, {
      _id: planId,
      person: personRef(person),
      managerId: manager?.id ?? null,
      managerName: manager?.name ?? null,
      reason: body.reason ?? request!.reason,
      requestId: body.requestId ?? null,
      areas: body.areas.map((area) => this.area(area)),
      support: body.support.map((item) => this.supportItem(item)),
      lengthDays: body.lengthDays ?? improvementPlans.lengthDays,
      checkInEveryDays: improvementPlans.checkInEveryDays,
      createdById: actor.id,
    } as Partial<ImprovementPlan>);
    await this.log(actor, plan, 'plan_drafted', 'Plan drafted');
    return plan;
  }

  async update(actor: Actor, id: string, body: any) {
    const plan = await this.loadAsAdmin(actor, id);
    if (plan.status === 'draft') {
      const { managerId, ...change } = body;
      if (body.areas)
        change.areas = body.areas.map((area: Partial<PlanArea>) =>
          this.area(area),
        );
      if (body.support)
        change.support = body.support.map((item: Partial<PlanSupport>) =>
          this.supportItem(item),
        );
      if (managerId)
        Object.assign(change, await this.managerFields(actor, plan, managerId));
      const saved = await this.save(plan, ['draft'], change);
      await this.log(
        actor,
        saved,
        'plan_updated',
        'Plan changed',
        Object.keys(body).join(', '),
      );
      return saved;
    }
    if (!['awaiting_acknowledgement', 'active'].includes(plan.status))
      return conflict(`This plan is ${plan.status}`);
    if (body.managerId || body.reason || body.lengthDays)
      return conflict('Only areas and support can change once a plan is open');

    const change: Partial<ImprovementPlan> = {};
    if (body.support) {
      const known = new Set(body.support.map((item: PlanSupport) => item.id));
      if (plan.support.some((item) => !known.has(item.id)))
        return badRequest('Support that was promised cannot be taken away');
      change.support = body.support.map((item: PlanSupport) => ({
        ...this.supportItem(item),
        ...plan.support.find((old) => old.id === item.id),
        title: item.title,
        owner: item.owner ?? null,
      }));
    }
    if (body.areas) {
      if (
        body.areas.length !== plan.areas.length ||
        plan.areas.some(
          (area) => !body.areas.some((item: PlanArea) => item.id === area.id),
        )
      ) {
        return badRequest(
          'Areas cannot be added or removed once a plan is open',
        );
      }
      change.areas = plan.areas.map((area) => {
        const next: PlanArea = body.areas.find(
          (item: PlanArea) => item.id === area.id,
        );
        if (
          next.kind !== area.kind ||
          next.baseline !== area.baseline ||
          next.title !== area.title
        )
          return badRequest('Only the target can change once a plan is open');
        if (!isFairer(area, next.target))
          return badRequest(
            `The target for ${area.title} can only become easier to reach`,
          );
        return { ...area, target: next.target };
      });
      if (
        change.areas.some((area, i) => area.target !== plan.areas[i]!.target)
      ) {
        const { improvementPlans } = await this.settings.get(
          actor.organizationId,
        );
        change.acknowledgement = null;
        change.acknowledgeBy = addWorkingDays(
          new Date(),
          improvementPlans.acknowledgeWithinWorkingDays,
        );
        change.status = 'awaiting_acknowledgement';
      }
    }
    const saved = await this.save(plan, [plan.status], change);
    await this.log(
      actor,
      saved,
      'plan_updated',
      'Plan changed',
      Object.keys(body).join(', '),
    );
    if (change.acknowledgeBy)
      await this.askToAcknowledge(
        actor,
        saved,
        'Your improvement plan has changed',
      );
    return saved;
  }

  async open(actor: Actor, id: string, now = new Date()) {
    const plan = await this.loadAsAdmin(actor, id);
    const { improvementPlans } = await this.settings.get(actor.organizationId);
    const gaps = openingGaps(plan, improvementPlans.requireSupport);
    if (gaps.length) return badRequest(gaps.join('. '));
    try {
      const saved = await this.save(plan, ['draft'], {
        status: 'awaiting_acknowledgement',
        live: true,
        startDate: now,
        endDate: addDays(now, plan.lengthDays),
        acknowledgeBy: addWorkingDays(
          now,
          improvementPlans.acknowledgeWithinWorkingDays,
        ),
        nextCheckInBy: addDays(now, plan.checkInEveryDays),
      });
      await this.log(actor, saved, 'plan_opened', 'Plan opened');
      await this.askToAcknowledge(actor, saved, 'You have an improvement plan');
      return saved;
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict(`${plan.person.name} already has an open plan`);
      throw error;
    }
  }

  // ---- Running ----

  async acknowledge(
    actor: Actor,
    id: string,
    body: { answer: 'agree' | 'disagree_in_part'; comment: string | null },
  ) {
    const plan = await this.load(actor, id);
    if (plan.person.id !== actor.id)
      return forbidden('Only the employee can acknowledge their plan');
    const saved = await this.save(plan, ['awaiting_acknowledgement'], {
      status: 'active',
      acknowledgement: {
        ...body,
        at: new Date(),
        byId: actor.id,
        byName: actor.name,
      },
    });
    await this.log(
      actor,
      saved,
      'plan_acknowledged',
      'Plan acknowledged',
      body.answer.replace(/_/g, ' '),
    );
    return this.view(actor, saved, new Date());
  }

  /** For an employee who will not acknowledge: the meeting is recorded instead. */
  async recordMeeting(
    actor: Actor,
    id: string,
    body: { heldAt: Date; notes: string },
  ) {
    const plan = await this.loadToRun(actor, id);
    const saved = await this.save(plan, ['awaiting_acknowledgement'], {
      status: 'active',
      acknowledgement: {
        answer: 'refused',
        comment: body.notes,
        at: body.heldAt,
        byId: actor.id,
        byName: actor.name,
      },
    });
    await this.log(
      actor,
      saved,
      'meeting_recorded',
      'Meeting recorded in place of an acknowledgement',
    );
    return saved;
  }

  async checkIn(
    actor: Actor,
    id: string,
    body: Pick<PlanCheckIn, 'heldAt' | 'notes' | 'areas'>,
  ) {
    const plan = await this.loadToRun(actor, id);
    if (
      body.areas.some(
        (item) => !plan.areas.some((area) => area.id === item.areaId),
      )
    )
      return badRequest('One of the areas is not in this plan');
    if (plan.startDate && body.heldAt < plan.startDate)
      return badRequest('The check-in is before the plan started');
    const entry: PlanCheckIn = {
      id: newId(),
      ...body,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
    };
    const saved = await this.save(
      plan,
      ['awaiting_acknowledgement', 'active'],
      {
        checkIns: [...plan.checkIns, entry],
        areas: plan.areas.map((area) => ({
          ...area,
          current:
            body.areas.find((item) => item.areaId === area.id)?.current ??
            area.current,
        })),
        nextCheckInBy: addDays(body.heldAt, plan.checkInEveryDays),
      },
    );
    await this.log(actor, saved, 'check_in_added', 'Check-in recorded');
    await this.tell(
      actor,
      [plan.person.id],
      'A check-in was added to your plan',
      'Open your plan to read the notes.',
      id,
    );
    return saved;
  }

  async addEmployeeNote(actor: Actor, id: string, text: string) {
    const plan = await this.load(actor, id);
    if (plan.person.id !== actor.id)
      return forbidden('Only the employee can add this note');
    const note = { id: newId(), text, at: new Date() };
    const saved = await this.plans.update(
      actor.organizationId,
      { _id: id, live: true },
      { $push: { employeeNotes: note } },
    );
    return saved ? note : conflict('This plan is closed');
  }

  async confirmSupport(actor: Actor, id: string, supportId: string) {
    const plan = await this.loadToRun(actor, id);
    const saved = await this.plans.update(
      actor.organizationId,
      {
        _id: id,
        live: true,
        support: { $elemMatch: { id: supportId, confirmedAt: null } },
      },
      {
        $set: {
          'support.$.confirmedAt': new Date(),
          'support.$.confirmedByName': actor.name,
        },
      },
    );
    if (!saved)
      return conflict(
        'This support is already confirmed, or is not in the plan',
      );
    await this.log(
      actor,
      plan,
      'support_confirmed',
      'Support confirmed',
      plan.support.find((item) => item.id === supportId)?.title,
    );
    return saved;
  }

  async pause(actor: Actor, id: string, note: string | null) {
    const plan = await this.loadAsAdmin(actor, id);
    const saved = await this.save(
      plan,
      ['awaiting_acknowledgement', 'active'],
      {
        status: 'paused',
        statusBeforePause: plan.status,
        pausedAt: new Date(),
      },
    );
    await this.log(actor, saved, 'plan_paused', 'Plan paused', note);
    await this.tell(
      actor,
      [plan.person.id, plan.managerId],
      `The plan for ${plan.person.name} is paused`,
      'Dates will move by the length of the pause.',
      id,
    );
    return saved;
  }

  /** Every open date moves by the length of the pause. */
  async resume(actor: Actor, id: string, now = new Date()) {
    const plan = await this.loadAsAdmin(actor, id);
    if (plan.status !== 'paused') return conflict('This plan is not paused');
    const days = Math.ceil((now.getTime() - plan.pausedAt!.getTime()) / DAY_MS);
    const move = (value: Date | null) => value && addDays(value, days);
    const saved = await this.save(plan, ['paused'], {
      status: plan.statusBeforePause ?? 'active',
      statusBeforePause: null,
      pausedAt: null,
      endDate: move(plan.endDate),
      acknowledgeBy: move(plan.acknowledgeBy),
      nextCheckInBy: move(plan.nextCheckInBy),
    });
    await this.log(
      actor,
      saved,
      'plan_resumed',
      'Plan resumed',
      `Dates moved by ${days} days`,
    );
    await this.tell(
      actor,
      [plan.person.id, plan.managerId],
      `The plan for ${plan.person.name} has resumed`,
      `It now ends on ${saved.endDate!.toDateString()}.`,
      id,
    );
    return saved;
  }

  async extend(
    actor: Actor,
    id: string,
    body: { days: number; reason: string },
  ) {
    const plan = await this.loadAsAdmin(actor, id);
    const { improvementPlans } = await this.settings.get(actor.organizationId);
    if (!improvementPlans.allowExtension)
      return forbidden('Extensions are turned off in settings');
    if (plan.extension) return conflict('A plan can be extended only once');
    if (body.days > improvementPlans.maxExtensionDays)
      return badRequest(
        `A plan can be extended by at most ${improvementPlans.maxExtensionDays} days`,
      );
    const saved = await this.save(plan, ['active'], {
      endDate: addDays(plan.endDate!, body.days),
      extension: { ...body, at: new Date() },
    });
    await this.log(
      actor,
      saved,
      'plan_extended',
      'Plan extended',
      `${body.days} days. ${body.reason}`,
    );
    await this.tell(
      actor,
      [plan.person.id, plan.managerId],
      `The plan for ${plan.person.name} was extended`,
      `It now ends on ${saved.endDate!.toDateString()}.`,
      id,
      (options, person) =>
        person.id === plan.person.id
          ? buildEmail(
              'PP-04',
              { manager: plan.managerName, new_end: saved.endDate },
              options,
            )
          : null,
    );
    return saved;
  }

  async changeManager(
    actor: Actor,
    id: string,
    body: { managerId: string; reason: string },
  ) {
    const plan = await this.loadAsAdmin(actor, id);
    const saved = await this.save(
      plan,
      ['draft', ...LIVE],
      await this.managerFields(actor, plan, body.managerId),
    );
    await this.log(
      actor,
      saved,
      'plan_manager_changed',
      'Plan manager changed',
      `${saved.managerName}. ${body.reason}`,
    );
    await this.tell(
      actor,
      [plan.person.id, saved.managerId],
      `${saved.managerName} now manages the plan for ${plan.person.name}`,
      'Open the plan to see the next check-in.',
      id,
    );
    return saved;
  }

  /** Met only when every target was reached; otherwise HR decides what is next. */
  async close(
    actor: Actor,
    id: string,
    body: {
      areas: {
        areaId: string;
        reached: boolean;
        current: string | number | null;
      }[];
      note: string;
    },
  ) {
    const plan = await this.loadAsAdmin(actor, id);
    if (
      plan.areas.some(
        (area) => !body.areas.some((item) => item.areaId === area.id),
      )
    )
      return badRequest('Say whether each target was reached');
    const areas = plan.areas.map((area) => {
      const result = body.areas.find((item) => item.areaId === area.id)!;
      return {
        ...area,
        reached: result.reached,
        current: result.current ?? area.current,
      };
    });
    const outcome = outcomeOf(areas);
    const saved = await this.save(plan, ['active'], {
      status: 'closed',
      live: false,
      areas,
      outcome,
      hrTakesOver: outcome === 'not_met',
      closingNote: body.note,
      closedAt: new Date(),
    });
    await this.log(
      actor,
      saved,
      'plan_closed',
      outcome === 'met' ? 'Plan closed: met' : 'Plan closed: not met',
    );
    await this.tell(
      actor,
      [plan.person.id, plan.managerId],
      `The plan for ${plan.person.name} has closed`,
      outcome === 'met'
        ? 'Every target was reached.'
        : 'HR will be in touch about what happens next.',
      id,
      (options, person) =>
        outcome === 'met' && person.id === plan.person.id
          ? buildEmail(
              'PP-05',
              { manager: plan.managerName, closed_at: new Date() },
              options,
            )
          : null,
    );
    return saved;
  }

  async cancel(actor: Actor, id: string, reason: string) {
    const plan = await this.loadAsAdmin(actor, id);
    const saved = await this.save(plan, ['draft', ...LIVE], {
      status: 'cancelled',
      live: false,
      cancelReason: reason,
      closedAt: new Date(),
    });
    await this.log(actor, saved, 'plan_cancelled', 'Plan cancelled', reason);
    if (plan.status !== 'draft')
      await this.tell(
        actor,
        [plan.person.id, plan.managerId],
        `The plan for ${plan.person.name} was cancelled`,
        'There is nothing more to do for it.',
        id,
      );
    return saved;
  }

  async nudge(actor: Actor, id: string) {
    const plan = await this.loadAsAdmin(actor, id);
    if (!['awaiting_acknowledgement', 'active'].includes(plan.status))
      return conflict(`This plan is ${plan.status}`);
    const waitingOnEmployee = plan.status === 'awaiting_acknowledgement';
    const directory = await this.people.directory(actor.organizationId);
    const person =
      directory.get(waitingOnEmployee ? plan.person.id : plan.managerId) ??
      badRequest('There is no one to remind');
    const sent = await this.notify.remind(
      actor,
      `plan:${id}`,
      [person],
      this.reminder(plan, waitingOnEmployee),
    );
    if (!sent.length)
      return conflict(
        `${person.name} was already reminded in the last 24 hours`,
      );
    await this.log(actor, plan, 'reminder_sent', 'Reminder sent', person.name);
    return { sentTo: person.name };
  }

  // ---- Job ----

  async chaseLate(now: Date): Promise<void> {
    const late = await this.plans.findAcrossOrganizations({
      live: true,
      $or: [
        { status: 'active', nextCheckInBy: { $lt: now } },
        { status: 'awaiting_acknowledgement', acknowledgeBy: { $lt: now } },
      ],
    });
    for (const plan of late) {
      const settings = await this.settings.get(plan.organizationId);
      const unacknowledged = plan.status === 'awaiting_acknowledgement';
      if (
        unacknowledged
          ? !settings.notifications.planNotAcknowledged
          : !settings.improvementPlans.nudgeLateCheckIns
      )
        continue;
      const directory = await this.people.directory(plan.organizationId, now);
      const since = unacknowledged ? plan.acknowledgeBy! : plan.nextCheckInBy!;
      const about = `plan:${String(plan._id)}`;
      const first = directory.get(
        unacknowledged ? plan.person.id : plan.managerId,
      );
      // One reminder a week, not one a day, for the same late step.
      if (first)
        await this.notify.remind(
          plan.organizationId,
          `${about}:late`,
          [first],
          this.reminder(plan, unacknowledged),
          7 * DAY_MS,
          now,
        );
      const owner = directory.get(plan.createdById);
      if (
        owner &&
        addDays(since, settings.improvementPlans.escalateAfterDays) < now
      ) {
        await this.notify.remind(
          plan.organizationId,
          `${about}:escalated`,
          [owner],
          {
            title: `The plan for ${plan.person.name} needs attention`,
            message: unacknowledged
              ? 'It has not been acknowledged.'
              : `A check-in was due on ${since.toDateString()}.`,
            entityId: plan._id,
            quiet: true,
          },
          7 * DAY_MS,
          now,
        );
      }
    }
  }

  // ---- Inside ----

  private canSee(actor: Actor, plan: ImprovementPlan): boolean {
    if (plan.person.id === actor.id)
      return (
        !['draft'].includes(plan.status) &&
        !(plan.status === 'cancelled' && !plan.startDate)
      );
    return (
      canReadAll(actor) ||
      (plan.managerId === actor.id && plan.status !== 'draft')
    );
  }

  /** Adds the HOD, who reads the plans of their department once they start. */
  private canRead(actor: Actor, plan: ImprovementPlan): boolean {
    return (
      this.canSee(actor, plan) ||
      (plan.status !== 'draft' && canReadPerson(actor, plan.person.id))
    );
  }

  private view(actor: Actor, plan: StoredPlan, now: Date) {
    const running = ['active', 'awaiting_acknowledgement'].includes(
      plan.status,
    );
    const own = plan.person.id === actor.id;
    return {
      ...plan,
      // The manager's words to HR are not addressed to the employee.
      requestId: own ? undefined : plan.requestId,
      createdById: own ? undefined : plan.createdById,
      checkInOverdue:
        running && Boolean(plan.nextCheckInBy && plan.nextCheckInBy < now),
      acknowledgementOverdue:
        plan.status === 'awaiting_acknowledgement' &&
        Boolean(plan.acknowledgeBy && plan.acknowledgeBy < now),
      pastEnd: running && Boolean(plan.endDate && plan.endDate < now),
    };
  }

  private async load(actor: Actor, id: string): Promise<StoredPlan> {
    const plan =
      (await this.plans.findById(actor.organizationId, id)) ??
      notFound('Improvement plan not found');
    return this.canSee(actor, plan)
      ? plan
      : forbidden('You cannot see this plan');
  }

  private async loadToRead(actor: Actor, id: string): Promise<StoredPlan> {
    const plan =
      (await this.plans.findById(actor.organizationId, id)) ??
      notFound('Improvement plan not found');
    return this.canRead(actor, plan)
      ? plan
      : forbidden('You cannot see this plan');
  }

  private async loadAsAdmin(actor: Actor, id: string): Promise<StoredPlan> {
    const plan = await this.load(actor, id);
    return plan.person.id === actor.id
      ? forbidden('You cannot change your own improvement plan')
      : plan;
  }

  private async loadToRun(actor: Actor, id: string): Promise<StoredPlan> {
    const plan = await this.loadAsAdmin(actor, id);
    return actor.isAdmin || plan.managerId === actor.id
      ? plan
      : forbidden('Only the plan’s manager can do this');
  }

  private async save(
    plan: StoredPlan,
    from: PlanStatus[],
    change: Partial<ImprovementPlan>,
  ): Promise<StoredPlan> {
    if (!from.includes(plan.status))
      return conflict(`This plan is ${plan.status.replace(/_/g, ' ')}`);
    const saved = await this.plans.update(
      plan.organizationId,
      { _id: plan._id, status: plan.status, updatedAt: plan.updatedAt },
      change,
    );
    return (
      saved ??
      conflict('This plan has just been changed. Reload it and try again.')
    );
  }

  private area(input: Partial<PlanArea>): PlanArea {
    return {
      id: input.id ?? newId(),
      title: input.title!,
      kind: input.kind!,
      baseline: input.baseline!,
      target: input.target!,
      unit: input.unit ?? null,
      current: null,
      reached: null,
    };
  }

  private supportItem(input: Partial<PlanSupport>): PlanSupport {
    return {
      id: input.id ?? newId(),
      title: input.title!,
      owner: input.owner ?? null,
      confirmedAt: null,
      confirmedByName: null,
    };
  }

  private async managerFields(
    actor: Actor,
    plan: StoredPlan,
    managerId: string,
  ) {
    const manager = (await this.people.directory(actor.organizationId)).require(
      managerId,
      'manager',
    );
    if (manager.id === plan.person.id)
      return badRequest('Someone cannot manage their own plan');
    return { managerId: manager.id, managerName: manager.name };
  }

  private async requireRequest(
    actor: Actor,
    id: string,
  ): Promise<Stored<PlanRequest>> {
    const request = await this.requests.findById(actor.organizationId, id);
    return request && request.person.id !== actor.id
      ? request
      : notFound('Plan request not found');
  }

  private async decideRequest(
    actor: Actor,
    request: Stored<PlanRequest>,
    change: Partial<PlanRequest>,
    verb: string,
    detail?: string,
  ) {
    const saved = await this.requests.update(
      actor.organizationId,
      { _id: request._id, status: 'pending' },
      {
        ...change,
        decidedById: actor.id,
        decidedByName: actor.name,
        decidedAt: new Date(),
      },
    );
    if (!saved) return conflict('This request has already been decided');
    await this.log(
      actor,
      request,
      `request_${verb}`,
      `Plan request ${verb}`,
      detail,
    );
    return saved;
  }

  private reminder(plan: StoredPlan, toEmployee: boolean): Message {
    return toEmployee
      ? {
          title: 'Please acknowledge your improvement plan',
          message: `It was due by ${plan.acknowledgeBy!.toDateString()}. You can agree, or say what you disagree with.`,
          entityId: plan._id,
          design: (options) =>
            buildEmail('PP-02', { due_date: plan.acknowledgeBy! }, options),
        }
      : {
          title: `A check-in is due with ${plan.person.name}`,
          message: `It ${plan.nextCheckInBy! < new Date() ? 'was' : 'is'} due by ${plan.nextCheckInBy!.toDateString()}.`,
          entityId: plan._id,
          quiet: true,
        };
  }

  private askToAcknowledge(actor: Actor, plan: StoredPlan, title: string) {
    return this.tell(
      actor,
      [plan.person.id],
      title,
      `Please read it and respond by ${plan.acknowledgeBy!.toDateString()}.`,
      plan._id,
      (options) =>
        buildEmail(
          'PP-01',
          { manager: plan.managerName, due_date: plan.acknowledgeBy! },
          options,
        ),
    );
  }

  private async tell(
    actor: Actor,
    ids: (string | null)[],
    title: string,
    message: string,
    entityId: unknown,
    design?: Message['design'],
  ) {
    const directory = await this.people.directory(actor.organizationId);
    await this.notify.send(
      actor,
      ids.map((personId) => directory.get(personId)),
      { title, message, entityId, design, quiet: true },
    );
  }

  private log(
    actor: Actor,
    about: { _id: unknown; person: { id: string; name: string } },
    event: string,
    title: string,
    detail?: string | null,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.IMPROVEMENT_PLAN,
      entityId: about._id,
      event,
      title,
      detail: detail ?? null,
      affectedId: about.person.id,
      affectedName: about.person.name,
    });
  }
}
