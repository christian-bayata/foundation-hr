import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { buildEmail, buildMessage } from '../../../email/email';
import { AppraisalRepository } from '../appraisals/appraisal.repository';
import { dueDate, stageOf } from '../cycles/cycle.rules';
import { Cycle, STAGE } from '../cycles/cycle.schema';
import { CycleService } from '../cycles/cycle.service';
import type { Settings } from '../settings/settings.defaults';
import { perspectivesFor } from '../settings/weights.rules';
import { Actor, canReadAll, canReadPerson } from '../shared/access/actor';
import { ActivityEntity } from '../shared/activity/activity.schema';
import {
  ActivityInput,
  ActivityQuery,
  ActivityService,
} from '../shared/activity/activity.service';
import { NotifyService } from '../shared/notify/notify.service';
import {
  Directory,
  PeopleService,
  Person,
  personRef,
} from '../shared/people/people.service';
import type { Stored } from '../shared/repository/org.repository';
import { parseCsv } from '../shared/util/csv-parser.util';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import {
  addDays,
  average,
  matches,
  paginate,
  round,
  toCsv,
} from '../shared/util/format';
import { KpiType } from '../shared/util/scoring';
import type { Paging } from '../shared/util/validation';
import { GoalCheckInRepository, GoalRepository } from './goal.repository';
import {
  blockers,
  goalProgress,
  perspectiveUse,
  sheetChecks,
  sheetStatus,
} from './goal.rules';
import { Goal, GoalLevel, KeyResult } from './goal.schema';
import { addGoalBody } from './goal.validation';

type StoredGoal = Stored<Goal>;
type StoredCycle = Stored<Cycle>;

export interface Sheet {
  cycleId: string;
  level: GoalLevel;
  departmentId?: string;
  ownerId?: string;
}

const BSC_FIELDS = [
  'perspective',
  'measure',
  'kpiMetric',
  'kpiType',
  'target',
  'threshold',
  'unit',
  'frequency',
  'source',
  'desiredResults',
];
const OKR_FIELDS = ['why', 'startDate', 'endDate', 'checkIn', 'keyResults'];
const MAX_ROWS = 5000;
const COLUMNS = {
  shared: [
    'level',
    'title',
    'description',
    'department_code',
    'owner_email',
    'aligned_to',
    'weight',
  ],
  bsc: [
    'perspective',
    'measure',
    'kpi_metric',
    'kpi_type',
    'target',
    'threshold',
    'unit',
    'frequency',
    'source',
  ],
  okr: ['why', 'start_date', 'end_date', 'check_in', 'key_results'],
};

@Injectable()
export class GoalService {
  constructor(
    private readonly goals: GoalRepository,
    private readonly checkIns: GoalCheckInRepository,
    private readonly appraisals: AppraisalRepository,
    private readonly cycles: CycleService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
  ) {}

  // ---- Reading ----

  async list(
    actor: Actor,
    query: Paging & Sheet & { perspective?: string; status?: string },
  ) {
    const [cycle, directory] = await Promise.all([
      this.cycles.require(actor.organizationId, query.cycleId),
      this.people.directory(actor.organizationId),
    ]);
    const settings = await this.cycles.settingsOf(cycle);
    const where: Record<string, any> = {
      cycleId: query.cycleId,
      level: query.level,
    };
    if (query.departmentId) {
      where[
        query.level === 'employee' ? 'owner.departmentId' : 'departmentId'
      ] = query.departmentId;
    }
    if (query.ownerId)
      where['owner.id'] = directory.get(query.ownerId)?.id ?? query.ownerId;
    if (query.perspective) where.perspective = query.perspective;
    if (query.status)
      where.status = query.status === 'in_progress' ? 'active' : query.status;

    const goals = (
      await this.goals.find(actor.organizationId, where, {
        sort: { createdAt: 1 },
      })
    )
      .filter((goal) => this.canSee(actor, directory, goal))
      .filter((goal) =>
        matches(query.search, goal.title, goal.owner?.name, goal.kpiMetric),
      )
      .map((goal) => this.view(goal, settings, directory))
      .filter(
        (goal) =>
          query.status !== 'in_progress' ||
          goal.displayStatus === 'in_progress',
      );
    const live = goals.filter((goal) => goal.status !== 'inactive');
    const oneSheet =
      query.level === 'company' || query.departmentId || query.ownerId;
    return {
      ...paginate(goals, query.page, query.limit),
      totalWeight: oneSheet
        ? round(
            live.reduce((sum, goal) => sum + goal.weight, 0),
            2,
          )
        : null,
      perspectives:
        oneSheet && cycle.framework === 'bsc'
          ? perspectiveUse(
              live,
              this.perspectives(
                settings,
                query.departmentId,
                directory.get(query.ownerId),
              ),
            )
          : null,
      progress: average(live.flatMap((goal) => goal.progress ?? [])),
    };
  }

  async retrieve(actor: Actor, id: string) {
    const { goal, cycle, directory } = await this.load(actor, id);
    if (!this.canSee(actor, directory, goal))
      return forbidden('You cannot see this goal');
    const settings = await this.cycles.settingsOf(cycle);
    const [parent, children, checkIns] = await Promise.all([
      goal.parentId
        ? this.goals.findById(actor.organizationId, goal.parentId)
        : null,
      this.goals.find(actor.organizationId, { parentId: id }),
      this.checkIns.find(
        actor.organizationId,
        { goalId: id },
        { sort: { createdAt: -1 }, limit: 50 },
      ),
    ]);
    return {
      ...this.view(goal, settings, directory),
      parent: parent && {
        id: String(parent._id),
        title: parent.title,
        level: parent.level,
      },
      supportedBy: children
        .filter((item) => this.canSee(actor, directory, item))
        .map((item) => ({
          id: String(item._id),
          title: item.title,
          level: item.level,
          owner: item.owner,
        })),
      checkIns,
    };
  }

  /** Departments with how far each has got with its goals. */
  async listDepartments(
    actor: Actor,
    query: Paging & { cycleId: string; status?: string },
  ) {
    const cycle = await this.cycles.require(
      actor.organizationId,
      query.cycleId,
    );
    const [settings, directory, goals] = await Promise.all([
      this.cycles.settingsOf(cycle),
      this.people.directory(actor.organizationId),
      this.goals.find(actor.organizationId, {
        cycleId: query.cycleId,
        level: 'department',
      }),
    ]);
    const own = directory.get(actor.id)?.departmentId;
    const rows = directory.departments
      .filter(
        (item) =>
          canReadAll(actor) || item.id === own || item.headId === actor.id,
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        headId: item.headId,
        headName: item.headName,
        ...this.sheetSummary(
          goals.filter((goal) => goal.departmentId === item.id),
          settings,
        ),
      }))
      .filter(
        (row) =>
          matches(query.search, row.name, row.headName) &&
          (!query.status || row.status === query.status),
      );
    return paginate(rows, query.page, query.limit);
  }

  /** People whose goals the caller can see, with the state of each set. */
  async listEmployees(
    actor: Actor,
    query: Paging & {
      cycleId: string;
      status?: string;
      departmentId?: string;
      managerId?: string;
    },
  ) {
    const cycle = await this.cycles.require(
      actor.organizationId,
      query.cycleId,
    );
    const [settings, directory, goals, appraisals] = await Promise.all([
      this.cycles.settingsOf(cycle),
      this.people.directory(actor.organizationId),
      this.goals.find(actor.organizationId, {
        cycleId: query.cycleId,
        level: 'employee',
      }),
      this.appraisals.find(
        actor.organizationId,
        { cycleId: query.cycleId, status: { $ne: 'exempt' } },
        { select: 'person managerId managerName' },
      ),
    ]);
    const rows = appraisals
      .filter((item) =>
        this.canSeePerson(actor, directory, item.person.id, item.managerId),
      )
      .map((item) => ({
        person: item.person,
        managerId: item.managerId,
        managerName: item.managerName,
        ...this.sheetSummary(
          goals.filter((goal) => goal.owner?.id === item.person.id),
          settings,
        ),
      }))
      .filter(
        (row) =>
          matches(query.search, row.person.name, row.person.department) &&
          (!query.status || row.status === query.status) &&
          (!query.departmentId ||
            row.person.departmentId === query.departmentId) &&
          (!query.managerId || row.managerId === query.managerId),
      )
      .sort((a, b) => a.person.name.localeCompare(b.person.name));
    return paginate(rows, query.page, query.limit);
  }

  async listActivity(actor: Actor, query: ActivityQuery & { goalId: string }) {
    const { goal, directory } = await this.load(actor, query.goalId);
    if (!this.canSee(actor, directory, goal))
      return forbidden('You cannot see this goal');
    return this.activity.list(
      actor,
      { entity: ActivityEntity.GOAL, entityId: query.goalId },
      query,
    );
  }

  // ---- Writing ----

  async add(actor: Actor, body: any) {
    const { cycle, directory, owner } = await this.openSheet(actor, body);
    const settings = await this.cycles.settingsOf(cycle);
    if (body.level === 'employee') {
      const { maxPerEmployee, employeesCreateOwn } =
        settings.general.objectives;
      if (owner!.id === actor.id && !actor.isAdmin) {
        if (!employeesCreateOwn)
          return forbidden('Your manager sets your goals');
        await this.checkWindow(cycle, settings, owner!.id);
      }
      const count = await this.goals.count(actor.organizationId, {
        cycleId: body.cycleId,
        'owner.id': owner!.id,
        status: { $ne: 'inactive' },
      });
      const most =
        cycle.framework === 'okr' ? settings.okr.maxObjectives : maxPerEmployee;
      if (most && count >= most)
        return badRequest(`A person can have at most ${most} goals`);
    }
    const data = this.shape(cycle, settings, body);
    if (data.parentId)
      await this.checkParent(
        actor.organizationId,
        body.cycleId,
        body.level,
        data.parentId,
        directory,
        body.departmentId ?? owner?.departmentId,
      );

    const goal = await this.goals.create(actor.organizationId, {
      ...data,
      cycleId: body.cycleId,
      framework: cycle.framework,
      level: body.level,
      departmentId: body.departmentId ?? null,
      owner: owner ? personRef(owner) : null,
      createdById: actor.id,
      createdByName: actor.name,
    });
    await this.log(actor, goal, { event: 'goal_added', title: 'Goal added' });
    return this.view(goal, settings, directory);
  }

  async update(actor: Actor, id: string, { active, ...body }: any) {
    const { goal, cycle, directory } = await this.loadForEdit(actor, id);
    const settings = await this.cycles.settingsOf(cycle);
    const own = goal.owner?.id === actor.id && !actor.isAdmin;
    if (
      own &&
      goal.status === 'active' &&
      !settings.general.objectives.approvedCanBeEdited
    ) {
      return forbidden('Agreed goals can only be changed by your manager');
    }
    const change: Partial<Goal> = this.shape(cycle, settings, body, goal);
    if (change.parentId) {
      if (change.parentId === id)
        return badRequest('A goal cannot support itself');
      await this.checkParent(
        actor.organizationId,
        goal.cycleId,
        goal.level,
        change.parentId,
        directory,
        goal.departmentId ?? goal.owner?.departmentId,
      );
    }
    if (active === false) change.status = 'inactive';
    else if (active === true && goal.status === 'inactive')
      change.status = 'draft';
    else if (
      goal.status === 'active' &&
      !this.canApprove(actor, directory, goal)
    )
      change.status = 'pending_approval';

    const saved = await this.goals.update(
      actor.organizationId,
      { _id: id, updatedAt: goal.updatedAt },
      change,
    );
    if (!saved)
      return conflict(
        'This goal has just been changed. Reload it and try again.',
      );
    const changed = Object.keys(change).filter(
      (key) =>
        JSON.stringify((goal as any)[key]) !==
        JSON.stringify((saved as any)[key]),
    );
    if (changed.length) {
      const describe = (key: string) => {
        const [from, to] = [(goal as any)[key], (saved as any)[key]];
        return typeof to === 'object' && to !== null
          ? key
          : `${key}: ${from ?? 'none'} to ${to ?? 'none'}`;
      };
      await this.log(actor, saved, {
        event: 'goal_updated',
        title: 'Goal changed',
        detail: changed.map(describe).join('; '),
      });
    }
    return this.view(saved, settings, directory);
  }

  async remove(actor: Actor, id: string, confirmTitle: string) {
    const { goal } = await this.loadForEdit(actor, id);
    if (confirmTitle.trim() !== goal.title)
      return badRequest('Type the title of the goal exactly to delete it');
    if (
      goal.status === 'active' &&
      goal.owner?.id === actor.id &&
      !actor.isAdmin
    ) {
      return forbidden('An agreed goal can only be deleted by your manager');
    }
    const unlinked = await this.goals.updateMany(
      actor.organizationId,
      { parentId: id },
      { $set: { parentId: null } },
    );
    await this.goals.remove(actor.organizationId, { _id: id });
    await this.checkIns.remove(actor.organizationId, { goalId: id });
    await this.log(actor, goal, {
      event: 'goal_removed',
      title: 'Goal deleted',
      detail: `${unlinked} goals unlinked`,
    });
    return { removed: true, unlinked };
  }

  async checkIn(
    actor: Actor,
    id: string,
    body: {
      actual?: number;
      keyResults?: {
        id: string;
        current: number;
        confidence?: KeyResult['confidence'];
      }[];
      note: string | null;
    },
  ) {
    const { goal, cycle, directory } = await this.loadForEdit(actor, id);
    if (goal.status !== 'active')
      return conflict('Only an agreed goal can be updated');
    const settings = await this.cycles.settingsOf(cycle);
    if ((goal.framework === 'okr') !== Boolean(body.keyResults)) {
      return badRequest(
        goal.framework === 'okr'
          ? 'Send the key results you are updating'
          : 'Send the actual result',
      );
    }
    const changes = (body.keyResults ?? []).map((item) => {
      const result =
        goal.keyResults.find((other) => other.id === item.id) ??
        badRequest('Key result not found');
      if (settings.okr.confidenceAtCheckIn && !item.confidence)
        return badRequest('Say how confident you are in each key result');
      return {
        result,
        to: item.current,
        confidence: item.confidence ?? result.confidence,
      };
    });
    const keyResults = goal.keyResults.map((result) => {
      const change = changes.find((item) => item.result.id === result.id);
      return change
        ? { ...result, current: change.to, confidence: change.confidence }
        : result;
    });
    const saved = await this.goals.update(
      actor.organizationId,
      { _id: id, updatedAt: goal.updatedAt },
      {
        ...(goal.framework === 'okr'
          ? { keyResults }
          : { actual: body.actual }),
        lastCheckInAt: new Date(),
      },
    );
    if (!saved)
      return conflict(
        'This goal has just been changed. Reload it and try again.',
      );
    await this.checkIns.create(actor.organizationId, {
      goalId: id,
      actual: body.actual ?? null,
      keyResults: changes.map(({ result, to, confidence }) => ({
        id: result.id,
        title: result.title,
        from: result.current,
        to,
        confidence,
      })),
      progress: goalProgress(saved, settings),
      note: body.note,
      byId: actor.id,
      byName: actor.name,
    });
    await this.log(actor, saved, {
      event: 'goal_check_in',
      title: 'Progress updated',
      detail: body.note,
    });
    return this.view(saved, settings, directory);
  }

  // ---- Agreeing goals ----

  /** Sends drafts for approval. Without an approval step they become active. */
  async submit(actor: Actor, sheet: Sheet) {
    const { cycle, directory, owner } = await this.openSheet(actor, sheet);
    if (sheet.level === 'company')
      return badRequest('Company goals are published, not submitted');
    const settings = await this.cycles.settingsOf(cycle);
    if (owner?.id === actor.id && !actor.isAdmin)
      await this.checkWindow(cycle, settings, owner.id);
    const needsApproval =
      sheet.level === 'department' ||
      settings.general.objectives.managerApproves;
    if (needsApproval && owner && !owner.managerId) {
      return badRequest(
        'There is no line manager to approve these goals. Ask a performance admin to approve them.',
      );
    }
    const result = await this.advance(
      actor,
      sheet,
      cycle,
      settings,
      owner,
      ['draft', 'sent_back'],
      needsApproval ? 'pending_approval' : 'active',
    );
    if (needsApproval) {
      const approver = owner ? [directory.get(owner.managerId)] : [];
      await this.notify.send(actor, approver, {
        title: `${owner?.name ?? 'A department'} sent goals for approval`,
        message: `${result.updated} goals for ${cycle.name} are waiting for you.`,
        entityId: cycle._id,
        design: (options) =>
          buildEmail(
            'GL-02',
            {
              employee: owner?.name ?? 'A department',
              goal_count: result.updated,
              weight_total: null,
              due_date: null,
            },
            options,
          ),
      });
    }
    return result;
  }

  async approve(actor: Actor, sheet: Sheet) {
    const { cycle, directory, owner } = await this.approverSheet(actor, sheet);
    const settings = await this.cycles.settingsOf(cycle);
    const result = await this.advance(
      actor,
      sheet,
      cycle,
      settings,
      owner,
      ['pending_approval'],
      'active',
    );
    const to =
      owner ?? directory.get(directory.department(sheet.departmentId)?.headId);
    await this.notify.send(actor, [to], {
      title: 'Goals approved',
      message: `${actor.name} approved ${owner ? 'your' : 'your department’s'} goals for ${cycle.name}.`,
      entityId: cycle._id,
      design: (options) =>
        owner
          ? buildEmail(
              'GL-03',
              { manager: actor.name, goal_count: result.updated },
              options,
            )
          : null,
    });
    return result;
  }

  async sendBack(
    actor: Actor,
    { reason, ...sheet }: Sheet & { reason: string },
  ) {
    const { cycle, directory, owner } = await this.approverSheet(actor, sheet);
    const goals = await this.sheetGoals(actor.organizationId, sheet, owner);
    const pending = goals.filter((goal) => goal.status === 'pending_approval');
    if (!pending.length) return conflict('No goals are waiting for approval');
    await this.goals.updateMany(
      actor.organizationId,
      {
        _id: { $in: pending.map((goal) => goal._id) },
        status: 'pending_approval',
      },
      { $set: { status: 'sent_back', sentBackReason: reason } },
    );
    await this.logAll(actor, pending, {
      event: 'goals_sent_back',
      title: 'Goals sent back',
      detail: reason,
    });
    await this.notify.send(
      actor,
      [
        owner ??
          directory.get(directory.department(sheet.departmentId)?.headId),
      ],
      {
        title: 'Goals sent back',
        message: `${actor.name} sent goals for ${cycle.name} back: ${reason}`,
        entityId: cycle._id,
        design: (options) =>
          pending.length === 1
            ? buildEmail(
                'GL-04',
                { manager: actor.name, goal: pending[0]!.title, note: reason },
                options,
              )
            : buildMessage(
                {
                  group: 'GL',
                  subject: `${actor.name} sent ${pending.length} goals back`,
                  heading: `${pending.length} goals need a change`,
                  blocks: [
                    { facts: [['Cycle', cycle.name]] },
                    { quote: reason, by: actor.name },
                  ],
                  button: 'Change these goals',
                },
                options,
              ),
      },
    );
    return { updated: pending.length };
  }

  /** Company goals, or a department's goals when an admin sets them directly. */
  async publish(actor: Actor, sheet: Sheet) {
    if (!actor.isAdmin)
      return forbidden('Only a performance admin can publish goals');
    if (sheet.level === 'employee')
      return badRequest(
        'Employee goals are submitted and approved, not published',
      );
    const { cycle } = await this.openSheet(actor, sheet);
    const settings = await this.cycles.settingsOf(cycle);
    return this.advance(
      actor,
      sheet,
      cycle,
      settings,
      null,
      ['draft', 'sent_back', 'pending_approval'],
      'active',
    );
  }

  // ---- Bulk upload ----

  template(framework: 'bsc' | 'okr') {
    const sample: Record<string, unknown> =
      framework === 'okr'
        ? {
            level: 'employee',
            title: 'Make onboarding faster',
            owner_email: 'name@company.com',
            aligned_to: 'Title of the goal above',
            key_results: 'Days to first login|10|3; New hire score|3.5|4.5',
          }
        : {
            level: 'employee',
            title: 'Grow revenue',
            owner_email: 'name@company.com',
            aligned_to: 'Title of the goal above',
            weight: 40,
            perspective: 'financial',
            kpi_type: 'higher_is_better',
            target: 100,
          };
    return toCsv(
      `${framework}-goals-template`,
      [sample],
      [...COLUMNS.shared, ...COLUMNS[framework]],
    );
  }

  /** Adds goals as drafts. One bad row stops the upload, and nothing is saved. */
  async bulkUpload(
    actor: Actor,
    body: { cycleId: string; csv: string; dryRun: boolean },
  ) {
    const [cycle, directory] = await Promise.all([
      this.cycles.require(actor.organizationId, body.cycleId),
      this.people.directory(actor.organizationId),
    ]);
    if (!['draft', 'active'].includes(cycle.status))
      return conflict(`This cycle is ${cycle.status}`);
    const settings = await this.cycles.settingsOf(cycle);
    const rows = parseCsv(body.csv.replace(/^\uFEFF/, ''));
    if (!rows.length) return badRequest('The file has no goals in it');
    if (rows.length > MAX_ROWS)
      return badRequest(`Upload at most ${MAX_ROWS} goals at a time`);

    const existing = await this.goals.find(
      actor.organizationId,
      { cycleId: body.cycleId },
      { select: 'title level departmentId' },
    );
    const taking = new Set(
      (
        await this.appraisals.find(
          actor.organizationId,
          { cycleId: body.cycleId },
          { select: 'person' },
        )
      ).map((item) => item.person.id),
    );
    const byEmail = new Map(
      directory
        .employees()
        .map((person) => [person.email.toLowerCase(), person]),
    );
    const errors: { row: number; message: string }[] = [];
    const goals: Partial<Goal>[] = [];

    rows.forEach((raw, index) => {
      const row = Object.fromEntries(
        Object.entries(raw).map(([key, value]) => [
          key.trim().toLowerCase(),
          value.trim(),
        ]),
      );
      try {
        const owner =
          row.level === 'employee'
            ? byEmail.get((row.owner_email ?? '').toLowerCase())
            : undefined;
        if (row.level === 'employee' && !owner)
          badRequest('owner_email does not match an active employee');
        if (owner && cycle.status === 'active' && !taking.has(owner.id))
          badRequest(`${owner.name} is not taking part in this cycle`);
        const department =
          row.level === 'department'
            ? directory.departments.find(
                (item) => item.code === row.department_code,
              )
            : undefined;
        if (row.level === 'department' && !department)
          badRequest('department_code does not match a department');
        let parentId: string | null = null;
        if (row.aligned_to) {
          const above = existing.filter(
            (goal) =>
              goal.title === row.aligned_to &&
              isAbove(goal.level, row.level as GoalLevel),
          );
          if (above.length !== 1)
            badRequest(
              above.length
                ? 'aligned_to matches more than one goal'
                : 'aligned_to does not match a goal above this one',
            );
          parentId = String(above[0]!._id);
        }
        const { error, value } = addGoalBody.validate(
          dropEmpty({
            cycleId: body.cycleId,
            level: row.level,
            title: row.title,
            description: row.description,
            departmentId: department?.id,
            ownerId: owner?.id,
            parentId,
            weight: row.weight,
            perspective: row.perspective,
            measure: row.measure,
            kpiMetric: row.kpi_metric,
            kpiType: row.kpi_type,
            target: row.target,
            threshold: row.threshold,
            unit: row.unit,
            frequency: row.frequency,
            source: row.source,
            why: row.why,
            startDate: row.start_date,
            endDate: row.end_date,
            checkIn: row.check_in,
            keyResults: row.key_results
              ? row.key_results
                  .split(';')
                  .filter((item) => item.trim())
                  .map((item) => {
                    const [title, start, target] = item
                      .split('|')
                      .map((part) => part.trim());
                    return { title, start, target };
                  })
              : undefined,
          }),
          { abortEarly: false },
        );
        if (error)
          badRequest(error.details.map((detail) => detail.message).join('. '));
        goals.push({
          ...this.shape(cycle, settings, value),
          cycleId: body.cycleId,
          framework: cycle.framework,
          level: value.level,
          departmentId: department?.id ?? null,
          owner: owner ? personRef(owner) : null,
          createdById: actor.id,
          createdByName: actor.name,
        });
      } catch (error) {
        errors.push({ row: index + 2, message: (error as Error).message });
      }
    });

    if (errors.length || body.dryRun)
      return { added: 0, valid: goals.length, errors };
    const saved = await this.goals.createMany(actor.organizationId, goals);
    await this.logAll(actor, saved, {
      event: 'goal_added',
      title: 'Goal added',
      detail: 'Bulk upload',
    });
    return { added: saved.length, valid: saved.length, errors };
  }

  // ---- Inside ----

  private perspectives(
    settings: Settings,
    departmentId?: string | null,
    owner?: Person | null,
  ) {
    return perspectivesFor(settings.bsc, owner ?? { departmentId });
  }

  private view(goal: StoredGoal, settings: Settings, directory: Directory) {
    const progress = goalProgress(goal, settings);
    const started = goal.actual !== null || goal.lastCheckInAt !== null;
    return {
      ...goal,
      department: directory.department(goal.departmentId)?.name ?? null,
      progress,
      displayStatus:
        goal.status === 'active' && started ? 'in_progress' : goal.status,
    };
  }

  private sheetSummary(goals: StoredGoal[], settings: Settings) {
    const live = goals.filter((goal) => goal.status !== 'inactive');
    const progress = average(
      live.flatMap((goal) => goalProgress(goal, settings) ?? []),
    );
    return {
      status: sheetStatus(goals.map((goal) => goal.status)),
      goalCount: live.length,
      totalWeight: round(
        live.reduce((sum, goal) => sum + goal.weight, 0),
        2,
      ),
      progress: progress === null ? null : round(progress),
    };
  }

  private canSeePerson(
    actor: Actor,
    directory: Directory,
    personId: string,
    managerId?: string | null,
  ): boolean {
    const person = directory.get(personId);
    return (
      canReadPerson(actor, personId) ||
      personId === actor.id ||
      managerId === actor.id ||
      person?.managerId === actor.id ||
      directory
        .headedBy(actor.id)
        .some((item) => item.id === person?.departmentId)
    );
  }

  private canSee(actor: Actor, directory: Directory, goal: Goal): boolean {
    if (canReadAll(actor)) return true;
    if (goal.level === 'employee')
      return this.canSeePerson(actor, directory, goal.owner!.id);
    if (goal.level === 'company') return goal.status === 'active';
    return (
      directory.department(goal.departmentId)?.headId === actor.id ||
      (goal.status === 'active' &&
        directory.get(actor.id)?.departmentId === goal.departmentId)
    );
  }

  private canEdit(
    actor: Actor,
    directory: Directory,
    target: {
      level: GoalLevel;
      departmentId?: string | null;
      ownerId?: string;
    },
  ): boolean {
    if (actor.isAdmin) return true;
    if (target.level === 'department')
      return directory.department(target.departmentId)?.headId === actor.id;
    if (target.level === 'employee')
      return (
        target.ownerId === actor.id ||
        directory.get(target.ownerId)?.managerId === actor.id
      );
    return false;
  }

  /** Admins approve department goals; line managers approve their reports'. */
  private canApprove(
    actor: Actor,
    directory: Directory,
    goal: { level: GoalLevel; owner?: { id: string } | null },
  ): boolean {
    if (goal.owner?.id === actor.id) return false;
    return (
      actor.isAdmin ||
      (goal.level === 'employee' &&
        directory.get(goal.owner?.id)?.managerId === actor.id)
    );
  }

  private async load(actor: Actor, id: string) {
    const goal =
      (await this.goals.findById(actor.organizationId, id)) ??
      notFound('Goal not found');
    const [cycle, directory] = await Promise.all([
      this.cycles.require(actor.organizationId, goal.cycleId),
      this.people.directory(actor.organizationId),
    ]);
    return { goal, cycle, directory };
  }

  private async loadForEdit(actor: Actor, id: string) {
    const loaded = await this.load(actor, id);
    const { goal, cycle, directory } = loaded;
    if (
      !this.canEdit(actor, directory, {
        level: goal.level,
        departmentId: goal.departmentId,
        ownerId: goal.owner?.id,
      })
    ) {
      return forbidden('You cannot change this goal');
    }
    await this.assertEditable(actor, cycle, goal.owner?.id);
    return loaded;
  }

  private async openSheet(actor: Actor, sheet: Sheet) {
    const [cycle, directory] = await Promise.all([
      this.cycles.require(actor.organizationId, sheet.cycleId),
      this.people.directory(actor.organizationId),
    ]);
    let owner: Person | null = null;
    if (sheet.level === 'employee')
      owner = directory.requireEmployee(sheet.ownerId ?? actor.id);
    if (
      sheet.level === 'department' &&
      !directory.department(sheet.departmentId)
    )
      return badRequest('Department not found');
    if (!this.canEdit(actor, directory, { ...sheet, ownerId: owner?.id }))
      return forbidden('You cannot change these goals');
    await this.assertEditable(actor, cycle, owner?.id);
    return { cycle, directory, owner };
  }

  private async approverSheet(actor: Actor, sheet: Sheet) {
    if (sheet.level === 'company')
      return badRequest('Company goals are published, not approved');
    if (sheet.level === 'employee' && !sheet.ownerId)
      return badRequest('Say whose goals these are');
    const opened = await this.openSheet(actor, sheet);
    if (
      !this.canApprove(actor, opened.directory, {
        level: sheet.level,
        owner: opened.owner,
      })
    ) {
      return forbidden(
        sheet.level === 'department'
          ? 'Only a performance admin approves department goals'
          : 'Only their line manager approves these goals',
      );
    }
    return opened;
  }

  /** Goals change only while the cycle is running and before they are scored. */
  private async assertEditable(
    actor: Actor,
    cycle: StoredCycle,
    ownerId?: string,
  ): Promise<void> {
    if (cycle.status === 'draft' && actor.isAdmin && !ownerId) return;
    await this.cycles.requireOpen(actor.organizationId, String(cycle._id));
    if (!ownerId) return;
    const appraisal = await this.appraisals.findOne(actor.organizationId, {
      cycleId: String(cycle._id),
      'person.id': ownerId,
    });
    if (!appraisal)
      return badRequest('This person is not taking part in the cycle');
    if (
      !['self_assessment', 'manager_review', 'on_hold'].includes(
        appraisal.status,
      )
    ) {
      conflict(
        'These goals have already been scored, so they can no longer change',
      );
    }
  }

  /** Employees set goals inside the setup window, or their own later deadline. */
  private async checkWindow(
    cycle: StoredCycle,
    settings: Settings,
    personId: string,
    now = new Date(),
  ): Promise<void> {
    const appraisal = await this.appraisals.findOne(cycle.organizationId, {
      cycleId: String(cycle._id),
      'person.id': personId,
    });
    const opened =
      stageOf(cycle, STAGE.GOALS)?.startDate ?? cycle.publishedAt ?? now;
    const windowEnd = addDays(
      opened,
      settings.general.objectives.setupWindowDays,
    );
    const stageEnd = dueDate(cycle, appraisal ?? { dueDates: {} }, STAGE.GOALS);
    if (now > windowEnd && (!stageEnd || now > stageEnd)) {
      conflict(
        'The time to set goals has passed. Ask your manager to add them.',
      );
    }
  }

  private async checkParent(
    organizationId: string,
    cycleId: string,
    level: GoalLevel,
    parentId: string,
    directory: Directory,
    departmentId?: string | null,
  ): Promise<void> {
    const parent = await this.goals.findOne(organizationId, {
      _id: parentId,
      cycleId,
    });
    if (!parent || !isAbove(parent.level, level))
      return badRequest(
        'Align the goal to one a level above it in the same cycle',
      );
    if (parent.level === 'department' && parent.departmentId !== departmentId) {
      badRequest(
        `Align to a goal of ${directory.department(departmentId)?.name ?? 'their own department'}`,
      );
    }
  }

  /** Keeps the fields of the cycle's framework and checks them against settings. */
  private shape(
    cycle: StoredCycle,
    settings: Settings,
    body: any,
    current?: Goal,
  ): Partial<Goal> {
    const own = cycle.framework === 'okr' ? OKR_FIELDS : BSC_FIELDS;
    const other = (cycle.framework === 'okr' ? BSC_FIELDS : OKR_FIELDS).filter(
      (key) => body[key] !== undefined && body[key] !== null,
    );
    if (other.length)
      return badRequest(
        `${other.join(', ')} cannot be used in ${cycle.framework === 'okr' ? 'an OKR' : 'a balanced scorecard'} cycle`,
      );

    const data: any = {};
    for (const key of ['title', 'description', 'parentId', 'weight', ...own])
      if (body[key] !== undefined) data[key] = body[key];
    const next = { ...current, ...data };

    if (cycle.framework === 'okr') {
      if (next.startDate && next.endDate && next.endDate < next.startDate)
        badRequest('The objective ends before it starts');
      if (!current && !data.checkIn) data.checkIn = settings.okr.checkIn;
      if (data.keyResults) {
        if (data.keyResults.length > settings.okr.maxKeyResults)
          badRequest(
            `An objective has at most ${settings.okr.maxKeyResults} key results`,
          );
        data.keyResults = data.keyResults.map((item: KeyResult) => {
          const before = current?.keyResults.find(
            (result) => result.id === item.id,
          );
          return {
            ...item,
            id: before?.id ?? new Types.ObjectId().toString(),
            unit: item.unit ?? null,
            start: item.start ?? before?.start ?? 0,
            current: before?.current ?? item.start ?? 0,
            confidence: before?.confidence ?? 'not_set',
          };
        });
      }
      return data;
    }

    if (
      !next.perspective ||
      !settings.bsc.perspectives.some((item) => item.key === next.perspective)
    ) {
      return badRequest(
        `Choose a perspective: ${settings.bsc.perspectives.map((item) => item.key).join(', ')}`,
      );
    }
    if (data.source && data.source !== current?.source) {
      const { sources } = settings.bsc;
      const listed = sources.find(
        (item) => item.name.toLowerCase() === data.source.toLowerCase(),
      );
      // Free text would let a goal skip the evidence its source asks for.
      if (sources.length && !listed)
        return badRequest(
          `Choose a data source: ${sources.map((item) => item.name).join('; ')}`,
        );
      data.source = listed?.name ?? data.source;
    }
    if (next.kpiType && !settings.bsc.kpiTypes.includes(next.kpiType))
      return badRequest('This KPI type is turned off in settings');
    if (
      [KpiType.THRESHOLD, KpiType.LOWER_THRESHOLD].includes(next.kpiType) &&
      typeof next.threshold !== 'number'
    ) {
      return badRequest('This KPI type needs a threshold');
    }
    if (
      next.kpiType === KpiType.RATING_SCALE &&
      typeof next.target === 'number' &&
      (next.target < 0 || next.target > 5)
    ) {
      return badRequest('The target of a rating scale is between 0 and 5');
    }
    return data;
  }

  private async sheetGoals(
    organizationId: string,
    sheet: Sheet,
    owner: Person | null,
  ): Promise<StoredGoal[]> {
    return this.goals.find(organizationId, {
      cycleId: sheet.cycleId,
      level: sheet.level,
      ...(sheet.level === 'department'
        ? { departmentId: sheet.departmentId }
        : {}),
      ...(owner ? { 'owner.id': owner.id } : {}),
    });
  }

  private async advance(
    actor: Actor,
    sheet: Sheet,
    cycle: StoredCycle,
    settings: Settings,
    owner: Person | null,
    from: Goal['status'][],
    to: 'pending_approval' | 'active',
  ) {
    const goals = await this.sheetGoals(actor.organizationId, sheet, owner);
    const moving = goals.filter((goal) => from.includes(goal.status));
    if (!moving.length)
      return conflict('There are no goals ready for this step');
    // Drafts that stay behind do not count towards the 100%.
    const counted = goals.filter(
      (goal) =>
        moving.includes(goal) ||
        ['active', 'pending_approval'].includes(goal.status),
    );
    const checks = sheetChecks(
      counted,
      cycle.framework,
      sheet.level,
      settings,
      this.perspectives(settings, sheet.departmentId, owner),
    );
    const problems = blockers(checks);
    if (problems.length) return badRequest(problems.join('. '));

    await this.goals.updateMany(
      actor.organizationId,
      { _id: { $in: moving.map((goal) => goal._id) }, status: { $in: from } },
      { $set: { status: to, sentBackReason: null } },
    );
    if (to === 'active' && owner)
      await this.releaseHold(actor.organizationId, sheet.cycleId, owner.id);
    await this.logAll(actor, moving, {
      event: to === 'active' ? 'goals_approved' : 'goals_submitted',
      title: to === 'active' ? 'Goals agreed' : 'Goals sent for approval',
    });
    return { updated: moving.length, status: to, checks };
  }

  /** An appraisal on hold for want of goals carries on once they are agreed. */
  private async releaseHold(
    organizationId: string,
    cycleId: string,
    personId: string,
  ): Promise<void> {
    const held = await this.appraisals.findOne(organizationId, {
      cycleId,
      'person.id': personId,
      status: 'on_hold',
    });
    if (!held) return;
    await this.appraisals.update(
      organizationId,
      { _id: held._id, status: 'on_hold' },
      { status: held.statusBefore ?? 'self_assessment', statusBefore: null },
    );
  }

  private log(
    actor: Actor,
    goal: StoredGoal,
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    return this.logAll(actor, [goal], entry);
  }

  private logAll(
    actor: Actor,
    goals: StoredGoal[],
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    return this.activity.record(
      actor,
      ...goals.map((goal) => ({
        entity: ActivityEntity.GOAL,
        entityId: goal._id,
        cycleId: goal.cycleId,
        affectedId: goal.owner?.id ?? null,
        affectedName: goal.owner?.name ?? goal.title,
        ...entry,
      })),
    );
  }
}

export const isAbove = (above: GoalLevel, below: GoalLevel): boolean =>
  above === 'company'
    ? below !== 'company'
    : above === 'department' && below === 'employee';

const dropEmpty = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== '' && item !== undefined,
    ),
  );
