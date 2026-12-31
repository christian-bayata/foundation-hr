import { Injectable, OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { buildEmail } from '../../../email/email';
import {
  FeedbackCycleRepository,
  FeedbackSubjectRepository,
} from '../feedback/feedback.repository';
import type { Settings } from '../settings/settings.defaults';
import { PerformanceSettingsService } from '../settings/settings.service';
import {
  Actor,
  canReadAll,
  canReadPerson,
  departmentClause,
} from '../shared/access/actor';
import { ExportService } from '../shared/access/export.service';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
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
import type {
  DevelopmentGoal,
  DevelopmentPlan,
  DevelopmentTemplate,
  GoalDraft,
  Suggestion,
} from './development-plan.schema';
import {
  DevelopmentPlanRepository,
  DevelopmentTemplateRepository,
  ImprovementPlanRepository,
} from './plan.repository';

type StoredPlan = Stored<DevelopmentPlan>;
type StoredTemplate = Stored<DevelopmentTemplate>;
const newId = () => new Types.ObjectId().toString();

/** Skills at least two people chose, so no one's own plan can be read from it. */
export function trainingNeeds(
  plans: Pick<DevelopmentPlan, 'private' | 'status' | 'person' | 'goals'>[],
) {
  const skills = new Map<
    string,
    { name: string; people: Set<string>; departments: Set<string> }
  >();
  for (const plan of plans) {
    if (plan.private || plan.status !== 'active') continue;
    for (const goal of plan.goals) {
      if (!goal.skill || goal.status === 'done') continue;
      const key = goal.skill.trim().toLowerCase();
      const entry = skills.get(key) ?? {
        name: goal.skill.trim(),
        people: new Set(),
        departments: new Set(),
      };
      entry.people.add(plan.person.id);
      if (plan.person.department) entry.departments.add(plan.person.department);
      skills.set(key, entry);
    }
  }
  return [...skills.values()]
    .filter((entry) => entry.people.size >= 2)
    .map((entry) => ({
      skill: entry.name,
      people: entry.people.size,
      departments: entry.departments.size,
    }))
    .sort((a, b) => b.people - a.people || a.skill.localeCompare(b.skill));
}

@Injectable()
export class DevelopmentPlanService implements OnModuleInit {
  constructor(
    private readonly plans: DevelopmentPlanRepository,
    private readonly templates: DevelopmentTemplateRepository,
    private readonly improvementPlans: ImprovementPlanRepository,
    private readonly feedbackCycles: FeedbackCycleRepository,
    private readonly feedbackSubjects: FeedbackSubjectRepository,
    private readonly settings: PerformanceSettingsService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('development-reminders', (now) => this.remindQuiet(now));
  }

  // ---- Reading ----

  async list(
    actor: Actor,
    query: Paging & {
      view: 'mine' | 'team' | 'all';
      status?: string;
      departmentId?: string;
    },
  ) {
    const settings = await this.settings.get(actor.organizationId);
    const where: Record<string, any> = {};
    if (query.status) where.status = query.status;
    if (!settings.developmentPlans.keepFinished) where.status = 'active';
    if (query.departmentId) where['person.departmentId'] = query.departmentId;
    if (query.view === 'mine') where['person.id'] = actor.id;
    else if (query.view === 'team') where.managerId = actor.id;
    else if (!canReadAll(actor))
      where.$or = [
        { 'person.id': actor.id },
        { managerId: actor.id },
        ...departmentClause(actor),
      ];
    const plans = await this.plans.find(actor.organizationId, where, {
      sort: { lastTouchedAt: -1 },
    });
    return paginate(
      plans
        .filter((plan) =>
          matches(query.search, plan.person.name, plan.person.department),
        )
        .map((plan) => this.view(actor, plan, settings)),
      query.page,
      query.limit,
    );
  }

  async retrieve(actor: Actor, id: string) {
    const plan = await this.require(actor, id);
    const settings = await this.settings.get(actor.organizationId);
    if (!this.isPart(actor, plan) && !canReadPerson(actor, plan.person.id))
      return forbidden('You cannot see this plan');
    return this.view(actor, plan, settings);
  }

  async needs(actor: Actor) {
    const settings = await this.settings.get(actor.organizationId);
    if (!settings.developmentPlans.countTrainingNeeds)
      return forbidden('Training needs are turned off in settings');
    return trainingNeeds(
      await this.plans.find(actor.organizationId, {
        status: 'active',
        private: false,
      }),
    );
  }

  /** People who had a 360 report and have no plan started since it closed. */
  async withoutPlan(actor: Actor, feedbackCycleId: string) {
    const cycle =
      (await this.feedbackCycles.findById(
        actor.organizationId,
        feedbackCycleId,
      )) ?? notFound('360 cycle not found');
    if (!cycle.closedAt) return conflict('This 360 cycle has not closed yet');
    const subjects = await this.feedbackSubjects.find(
      actor.organizationId,
      { cycleId: feedbackCycleId, excluded: false },
      { sort: { 'person.name': 1 } },
    );
    const plans = await this.plans.find(
      actor.organizationId,
      {
        'person.id': { $in: subjects.map((item) => item.person.id) },
        status: 'active',
      },
      { select: 'person' },
    );
    return subjects
      .filter(
        (item) => !plans.some((plan) => plan.person.id === item.person.id),
      )
      .map((item) => ({
        person: item.person,
        managerName: item.managerName,
        conversationHeldAt: item.conversation?.heldAt ?? null,
        agreedGoals: item.conversation?.goals.length ?? 0,
      }));
  }

  async export(actor: Actor) {
    const settings = await this.settings.get(actor.organizationId);
    await this.exports.allow(
      actor,
      settings,
      { includeRestricted: false },
      {
        entity: ActivityEntity.DEVELOPMENT_PLAN,
        entityId: 'all',
        what: 'Development plans',
      },
    );
    if (settings.developmentPlans.visibility === 'manager_only')
      return forbidden(
        'Development plans are kept between employees and managers',
      );
    const plans = await this.plans.find(
      actor.organizationId,
      { private: false },
      { sort: { 'person.name': 1 } },
    );
    return toCsv(
      'development-plans',
      plans.flatMap((plan) =>
        plan.goals.map((goal) => ({
          employee: plan.person.name,
          department: plan.person.department,
          manager: plan.managerName,
          goal: goal.title,
          skill: goal.skill,
          category: goal.category,
          due: goal.dueDate,
          status: goal.status,
        })),
      ),
      [
        'employee',
        'department',
        'manager',
        'goal',
        'skill',
        'category',
        'due',
        'status',
      ],
    );
  }

  // ---- The plan ----

  async add(
    actor: Actor,
    body: { employeeId?: string; goals: GoalDraft[]; private: boolean },
  ) {
    const directory = await this.people.directory(actor.organizationId);
    const person = directory.requireEmployee(body.employeeId ?? actor.id);
    const own = person.id === actor.id;
    if (!own && person.managerId !== actor.id)
      return forbidden('Only the employee or their manager can start a plan');
    if (body.private && !own)
      return forbidden('Only the employee can make a plan private');
    if (body.private) await this.assertPrivateAllowed(actor.organizationId);
    await this.assertNotPaused(actor.organizationId, person.id);
    const now = new Date();
    const plan = await this.create(actor.organizationId, {
      person: personRef(person),
      managerId: person.managerId,
      managerName: person.managerName,
      private: body.private,
      goals: body.goals.map((goal) => this.goal(goal)),
      agreedByEmployeeAt: own ? now : null,
      agreedByManagerAt: own ? null : now,
      lastTouchedAt: now,
    });
    await this.log(
      actor,
      plan,
      'development_plan_started',
      'Development plan started',
    );
    await this.tellOther(actor, plan, 'started a development plan', true);
    return plan;
  }

  async update(
    actor: Actor,
    id: string,
    body: { goals?: DevelopmentGoal[]; finished?: boolean },
  ) {
    const plan = await this.loadAsPart(actor, id);
    const own = plan.person.id === actor.id;
    const now = new Date();
    const change: Partial<DevelopmentPlan> = { lastTouchedAt: now };
    if (body.goals) {
      const outline = (goals: DevelopmentGoal[]) =>
        JSON.stringify(
          goals.map(
            ({ id: goalId, title, skill, category, actions, dueDate }) => [
              goalId,
              title,
              skill,
              category,
              actions,
              dueDate && new Date(dueDate).getTime(),
            ],
          ),
        );
      change.goals = body.goals.map((goal) => ({
        ...this.goal(goal),
        id: plan.goals.find((old) => old.id === goal.id)?.id ?? newId(),
        status: goal.status,
      }));
      // Progress needs no new agreement; a different goal does.
      if (outline(change.goals) !== outline(plan.goals)) {
        change.agreedByEmployeeAt = own ? now : null;
        change.agreedByManagerAt = own ? null : now;
      }
    }
    if (body.finished !== undefined)
      change.status = body.finished ? 'finished' : 'active';
    const saved = await this.save(plan, change);
    await this.log(
      actor,
      saved,
      'development_plan_updated',
      body.finished ? 'Development plan finished' : 'Development plan changed',
    );
    if (change.agreedByEmployeeAt === null || change.agreedByManagerAt === null)
      await this.tellOther(
        actor,
        saved,
        'changed the goals in the development plan',
      );
    return saved;
  }

  async agree(actor: Actor, id: string) {
    const plan = await this.loadAsPart(actor, id);
    if (!plan.goals.length)
      return badRequest('Add a goal before agreeing the plan');
    const field =
      plan.person.id === actor.id ? 'agreedByEmployeeAt' : 'agreedByManagerAt';
    if (plan[field]) return conflict('You have already agreed this plan');
    const saved = await this.save(plan, { [field]: new Date() });
    await this.log(
      actor,
      saved,
      'development_plan_agreed',
      'Development plan agreed',
    );
    await this.tellOther(actor, saved, 'agreed the development plan');
    return saved;
  }

  async setPrivacy(actor: Actor, id: string, isPrivate: boolean) {
    const plan = await this.loadAsPart(actor, id);
    if (plan.person.id !== actor.id)
      return forbidden('Only the employee can choose who sees their plan');
    if (isPrivate) await this.assertPrivateAllowed(actor.organizationId);
    return this.save(plan, { private: isPrivate });
  }

  async addUpdate(
    actor: Actor,
    id: string,
    body: { text: string; goalId: string | null },
  ) {
    const plan = await this.loadAsPart(actor, id);
    if (body.goalId && !plan.goals.some((goal) => goal.id === body.goalId))
      return badRequest('That goal is not in this plan');
    const update = {
      id: newId(),
      ...body,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
    };
    await this.save(plan, {
      updates: [...plan.updates, update],
      lastTouchedAt: update.at,
    });
    return update;
  }

  async addConversation(
    actor: Actor,
    id: string,
    body: { heldAt: Date; notes: string | null },
  ) {
    const plan = await this.loadAsPart(actor, id);
    const conversation = {
      id: newId(),
      ...body,
      byId: actor.id,
      byName: actor.name,
    };
    await this.save(plan, {
      conversations: [...plan.conversations, conversation],
      lastTouchedAt: new Date(),
    });
    await this.log(
      actor,
      plan,
      'development_conversation',
      'Conversation logged',
    );
    return conversation;
  }

  // ---- Suggestions and support ----

  async suggest(actor: Actor, id: string, goal: GoalDraft) {
    const plan = await this.loadToHelp(actor, id);
    const suggestion: Suggestion = {
      ...goal,
      id: newId(),
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
      status: 'open',
    };
    await this.save(plan, { suggestions: [...plan.suggestions, suggestion] });
    await this.tell(
      actor,
      plan.person.id,
      `${actor.name} suggested a development goal`,
      `${goal.title}. You choose whether to add it.`,
      id,
    );
    return suggestion;
  }

  async answerSuggestion(
    actor: Actor,
    id: string,
    itemId: string,
    accept: boolean,
  ) {
    const plan = await this.loadAsPart(actor, id);
    if (plan.person.id !== actor.id)
      return forbidden('Only the employee can answer a suggestion');
    const suggestion =
      plan.suggestions.find(
        (item) => item.id === itemId && item.status === 'open',
      ) ?? notFound('Suggestion not found');
    if (accept && plan.goals.length >= 10)
      return badRequest('A plan holds at most ten goals');
    return this.save(plan, {
      suggestions: plan.suggestions.map((item) =>
        item.id === itemId
          ? { ...item, status: accept ? 'accepted' : 'declined' }
          : item,
      ),
      ...(accept
        ? {
            goals: [...plan.goals, this.goal(suggestion)],
            agreedByEmployeeAt: new Date(),
            agreedByManagerAt:
              suggestion.byId === plan.managerId
                ? plan.agreedByManagerAt
                : null,
            lastTouchedAt: new Date(),
          }
        : {}),
    });
  }

  async offerSupport(actor: Actor, id: string, text: string) {
    const settings = await this.settings.get(actor.organizationId);
    if (!settings.developmentPlans.allowSupportOffers)
      return forbidden('Offers of support are turned off in settings');
    const plan = await this.loadToHelp(actor, id);
    const offer = {
      id: newId(),
      text,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
      status: 'open' as const,
    };
    await this.save(plan, { offers: [...plan.offers, offer] });
    await this.tell(
      actor,
      plan.person.id,
      `${actor.name} offered to help`,
      `${text}\nYou are free to say no.`,
      id,
    );
    return offer;
  }

  async answerOffer(actor: Actor, id: string, itemId: string, accept: boolean) {
    const plan = await this.loadAsPart(actor, id);
    if (plan.person.id !== actor.id)
      return forbidden('Only the employee can answer an offer');
    const offer =
      plan.offers.find(
        (item) => item.id === itemId && item.status === 'open',
      ) ?? notFound('Offer not found');
    const saved = await this.save(plan, {
      offers: plan.offers.map((item) =>
        item.id === itemId
          ? { ...item, status: accept ? 'accepted' : 'declined' }
          : item,
      ),
    });
    if (accept)
      await this.tell(
        actor,
        offer.byId,
        `${actor.name} accepted your offer`,
        offer.text,
        id,
      );
    return saved;
  }

  // ---- Templates ----

  async listTemplates(actor: Actor, query: Paging & { status?: string }) {
    const where = canReadAll(actor)
      ? query.status
        ? { status: query.status }
        : {}
      : { status: 'published' };
    const items = await this.templates.find(actor.organizationId, where, {
      sort: { name: 1 },
    });
    return paginate(
      items.filter((item) => matches(query.search, item.name)),
      query.page,
      query.limit,
    );
  }

  async requireTemplate(actor: Actor, id: string): Promise<StoredTemplate> {
    const template = await this.templates.findById(actor.organizationId, id);
    return template && (canReadAll(actor) || template.status === 'published')
      ? template
      : notFound('Template not found');
  }

  addTemplate(
    actor: Actor,
    body: Pick<DevelopmentTemplate, 'name' | 'description' | 'mode' | 'goals'>,
  ) {
    return this.templates.create(actor.organizationId, body);
  }

  /** Goals are copied when a template is assigned, so running plans stay put. */
  async updateTemplate(
    actor: Actor,
    id: string,
    body: Partial<DevelopmentTemplate>,
  ) {
    await this.requireTemplate(actor, id);
    return (
      (await this.templates.update(
        actor.organizationId,
        { _id: id, status: { $ne: 'archived' } },
        body,
      )) ?? conflict('An archived template cannot change')
    );
  }

  async moveTemplate(actor: Actor, id: string, to: 'published' | 'archived') {
    const template = await this.requireTemplate(actor, id);
    return (
      (await this.templates.update(
        actor.organizationId,
        { _id: id, status: { $ne: to } },
        { status: to },
      )) ?? conflict(`This template is already ${template.status}`)
    );
  }

  async assignTemplate(actor: Actor, id: string, employeeIds: string[]) {
    const template = await this.requireTemplate(actor, id);
    if (template.status !== 'published')
      return conflict('Publish the template before assigning it');
    const directory = await this.people.directory(actor.organizationId);
    const people = employeeIds.map((employeeId) =>
      directory.requireEmployee(employeeId),
    );
    if (
      !actor.isAdmin &&
      people.some((person) => person.managerId !== actor.id)
    )
      return forbidden('You can only assign templates to people you manage');
    const now = new Date();
    const pick = template.mode === 'pick';
    let skipped = 0;
    for (const person of people) {
      const existing = await this.plans.findOne(actor.organizationId, {
        'person.id': person.id,
        status: 'active',
      });
      const goals = pick ? [] : template.goals.map((goal) => this.goal(goal));
      const suggestions: Suggestion[] = pick
        ? template.goals.map((goal) => ({
            ...goal,
            id: newId(),
            byId: actor.id,
            byName: actor.name,
            at: now,
            status: 'open',
          }))
        : [];
      if (existing && existing.goals.length + goals.length > 10) {
        skipped += 1;
        continue;
      }
      const saved = existing
        ? await this.save(existing, {
            goals: [...existing.goals, ...goals],
            suggestions: [...existing.suggestions, ...suggestions],
            ...(goals.length
              ? { agreedByEmployeeAt: null, agreedByManagerAt: null }
              : {}),
          })
        : await this.create(actor.organizationId, {
            person: personRef(person),
            managerId: person.managerId,
            managerName: person.managerName,
            goals,
            suggestions,
            lastTouchedAt: now,
          });
      await this.log(
        actor,
        saved,
        'template_assigned',
        'Template assigned',
        template.name,
      );
      await this.tell(
        actor,
        person.id,
        `${template.name} was added to your development plan`,
        pick
          ? 'Pick one or two goals that suit you.'
          : 'Open your plan to see the goals.',
        saved._id,
        (options) =>
          buildEmail(
            'PP-08',
            {
              note: null,
              assigned_by: actor.name,
              template: template.name,
              dates: null,
            },
            {
              ...options,
              extra: [
                pick
                  ? `${actor.name} suggested the goals. Pick one or two that suit you.`
                  : `${actor.name} added the goals. Change any that do not fit.`,
              ],
            },
          ),
      );
    }
    return { assigned: people.length - skipped, skipped };
  }

  // ---- Job ----

  /** Asks about quiet plans, at most once a month each. */
  async remindQuiet(now: Date): Promise<void> {
    const quiet = await this.plans.findAcrossOrganizations({
      status: 'active',
      lastTouchedAt: { $lt: addDays(now, -14) },
    });
    for (const plan of quiet) {
      const { developmentPlans } = await this.settings.get(plan.organizationId);
      if (plan.lastTouchedAt > addDays(now, -developmentPlans.remindAfterDays))
        continue;
      if (
        !developmentPlans.continueDuringImprovementPlan &&
        (await this.hasImprovementPlan(plan.organizationId, plan.person.id))
      )
        continue;
      const person = (
        await this.people.directory(plan.organizationId, now)
      ).get(plan.person.id);
      if (!person?.active) continue;
      await this.notify.remind(
        plan.organizationId,
        `development:${String(plan._id)}`,
        [person],
        {
          title: 'How is your development plan going?',
          message: 'Add a short update, or change a goal that no longer fits.',
          entityId: plan._id,
          design: (options) =>
            buildEmail('PP-10', { last_update: plan.lastTouchedAt }, options),
        },
        30 * DAY_MS,
        now,
      );
    }
  }

  // ---- Inside ----

  private isPart(actor: Actor, plan: DevelopmentPlan): boolean {
    return [plan.person.id, plan.managerId].includes(actor.id);
  }

  private view(actor: Actor, plan: StoredPlan, settings: Settings) {
    if (this.isPart(actor, plan))
      return {
        ...plan,
        agreed: Boolean(plan.agreedByEmployeeAt && plan.agreedByManagerAt),
        hidden: false,
      };
    if (
      plan.private ||
      settings.developmentPlans.visibility === 'manager_only'
    ) {
      return {
        _id: plan._id,
        person: plan.person,
        managerName: plan.managerName,
        status: plan.status,
        private: plan.private,
        hidden: true,
      };
    }
    return {
      ...plan,
      agreed: Boolean(plan.agreedByEmployeeAt && plan.agreedByManagerAt),
      hidden: false,
    };
  }

  private async require(actor: Actor, id: string): Promise<StoredPlan> {
    return (
      (await this.plans.findById(actor.organizationId, id)) ??
      notFound('Development plan not found')
    );
  }

  private async loadAsPart(actor: Actor, id: string): Promise<StoredPlan> {
    const plan = await this.require(actor, id);
    if (!this.isPart(actor, plan))
      return forbidden(
        'Only the employee and their manager can change this plan',
      );
    await this.assertNotPaused(actor.organizationId, plan.person.id);
    return plan;
  }

  /** Managers and HR can suggest and offer, except on a plan hidden from HR. */
  private async loadToHelp(actor: Actor, id: string): Promise<StoredPlan> {
    const plan = await this.require(actor, id);
    if (plan.person.id === actor.id)
      return badRequest('This is your own plan. Change it directly.');
    if (plan.managerId === actor.id) return plan;
    const { developmentPlans } = await this.settings.get(actor.organizationId);
    return actor.isAdmin &&
      !plan.private &&
      developmentPlans.visibility !== 'manager_only'
      ? plan
      : forbidden('You cannot see this plan');
  }

  private async assertPrivateAllowed(organizationId: string): Promise<void> {
    if (
      !(await this.settings.get(organizationId)).developmentPlans.allowPrivate
    )
      forbidden('Private plans are turned off in settings');
  }

  private async hasImprovementPlan(
    organizationId: string,
    personId: string,
  ): Promise<boolean> {
    return (
      (await this.improvementPlans.count(organizationId, {
        'person.id': personId,
        live: true,
      })) > 0
    );
  }

  private async assertNotPaused(
    organizationId: string,
    personId: string,
  ): Promise<void> {
    const { developmentPlans } = await this.settings.get(organizationId);
    if (
      !developmentPlans.continueDuringImprovementPlan &&
      (await this.hasImprovementPlan(organizationId, personId))
    ) {
      conflict('Development plans wait while an improvement plan is open');
    }
  }

  private async create(
    organizationId: string,
    data: Partial<DevelopmentPlan>,
  ): Promise<StoredPlan> {
    try {
      return await this.plans.create(organizationId, data);
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('This person already has a development plan');
      throw error;
    }
  }

  private async save(
    plan: StoredPlan,
    change: Partial<DevelopmentPlan>,
  ): Promise<StoredPlan> {
    try {
      const saved = await this.plans.update(
        plan.organizationId,
        { _id: plan._id, updatedAt: plan.updatedAt },
        change,
      );
      return (
        saved ??
        conflict('This plan has just been changed. Reload it and try again.')
      );
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('This person already has another active plan');
      throw error;
    }
  }

  private goal(input: GoalDraft): DevelopmentGoal {
    return {
      id: newId(),
      title: input.title,
      skill: input.skill ?? null,
      category: input.category,
      actions: input.actions ?? null,
      dueDate: input.dueDate ?? null,
      status: 'not_started',
    };
  }

  private async tell(
    actor: Actor,
    personId: string,
    title: string,
    message: string,
    entityId: unknown,
    design?: Message['design'],
  ) {
    await this.notify.send(
      actor,
      [(await this.people.directory(actor.organizationId)).get(personId)],
      { title, message, entityId, design },
    );
  }

  private async tellOther(
    actor: Actor,
    plan: StoredPlan,
    what: string,
    shared = false,
  ) {
    const other = plan.person.id === actor.id ? plan.managerId : plan.person.id;
    if (other)
      await this.tell(
        actor,
        other,
        `${actor.name} ${what}`,
        'Open the plan to read it.',
        plan._id,
        (options) =>
          shared && plan.person.id === actor.id
            ? buildEmail(
                'PP-09',
                {
                  employee: actor.name,
                  goal_count: plan.goals.length,
                  help_needed: null,
                },
                options,
              )
            : null,
      );
  }

  /** Private plans leave no trace HR could read beyond the fact they exist. */
  private async log(
    actor: Actor,
    plan: StoredPlan,
    event: string,
    title: string,
    detail: string | null = null,
  ) {
    if (plan.private) return;
    await this.activity.record(actor, {
      entity: ActivityEntity.DEVELOPMENT_PLAN,
      entityId: plan._id,
      event,
      title,
      detail,
      affectedId: plan.person.id,
      affectedName: plan.person.name,
    });
  }
}
