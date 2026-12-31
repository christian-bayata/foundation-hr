import { Injectable, OnModuleInit } from '@nestjs/common';
import { buildEmail, longDate } from '../../../email/email';
import { CycleRepository } from '../cycles/cycle.repository';
import {
  employeesCanSee,
  managersCanSee,
  stageOf,
} from '../cycles/cycle.rules';
import { STAGE } from '../cycles/cycle.schema';
import {
  DevelopmentPlanRepository,
  ImprovementPlanRepository,
} from '../plans/plan.repository';
import { QuestionSetService } from '../settings/question-set.service';
import { CompetencyRepository } from '../settings/settings.repository';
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
import {
  ActivityInput,
  ActivityQuery,
  ActivityService,
} from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { NotifyService } from '../shared/notify/notify.service';
import {
  Directory,
  PeopleService,
  Person,
  personRef,
} from '../shared/people/people.service';
import { isDuplicateKey, Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import {
  daysBetween,
  endOfDay,
  escapeRegex,
  matches,
  meta,
  paginate,
  toCsv,
} from '../shared/util/format';
import type { Paging } from '../shared/util/validation';
import {
  FeedbackCycleRepository,
  FeedbackRaterRepository,
  FeedbackResponseRepository,
  FeedbackSubjectRepository,
} from './feedback.repository';
import {
  Answer,
  FeedbackCycle,
  FeedbackRater,
  FeedbackStatus,
  FeedbackSubject,
  Relationship,
} from './feedback.schema';
import { buildReport, johariWindow } from './report.rules';

type StoredCycle = Stored<FeedbackCycle>;
type StoredSubject = Stored<FeedbackSubject>;
type StoredRater = Stored<FeedbackRater>;

/** How many of each a person may have. Peers are the only required group. */
export const RATER_LIMITS: Partial<
  Record<Relationship, { min: number; max: number }>
> = {
  peer: { min: 3, max: 5 },
  direct_report: { min: 0, max: 6 },
  cross_functional: { min: 0, max: 3 },
};
const PENDING = ['waiting', 'started'];

@Injectable()
export class FeedbackService implements OnModuleInit {
  constructor(
    private readonly cycles: FeedbackCycleRepository,
    private readonly subjects: FeedbackSubjectRepository,
    private readonly raters: FeedbackRaterRepository,
    private readonly responses: FeedbackResponseRepository,
    private readonly appraisalCycles: CycleRepository,
    private readonly plans: DevelopmentPlanRepository,
    private readonly improvementPlans: ImprovementPlanRepository,
    private readonly questionSets: QuestionSetService,
    private readonly competencies: CompetencyRepository,
    private readonly settings: PerformanceSettingsService,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('feedback-dates', (now) => this.runDates(now));
  }

  // ---- Cycles ----

  async list(actor: Actor, query: Paging & { status?: FeedbackStatus }) {
    const where: Record<string, any> = {};
    if (query.status) where.status = query.status;
    if (query.search) where.name = new RegExp(escapeRegex(query.search), 'i');
    if (!canReadAll(actor)) {
      const mine = await this.subjects.find(
        actor.organizationId,
        {
          $or: [
            { 'person.id': actor.id },
            { managerId: actor.id },
            ...departmentClause(actor),
          ],
          excluded: false,
        },
        { select: 'cycleId' },
      );
      where._id = { $in: [...new Set(mine.map((item) => item.cycleId))] };
      where.status =
        query.status && query.status !== 'draft'
          ? query.status
          : { $ne: 'draft' };
    }
    const [items, total] = await Promise.all([
      this.cycles.find(actor.organizationId, where, {
        sort: { createdAt: -1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
      this.cycles.count(actor.organizationId, where),
    ]);
    if (!canReadAll(actor))
      return {
        items: items.map((cycle) => this.brief(cycle)),
        meta: meta(total, query.page, query.limit),
      };
    const cycleIds = items.map((cycle) => String(cycle._id));
    const [subjects, raters] = await Promise.all([
      this.subjects.find(
        actor.organizationId,
        { cycleId: { $in: cycleIds }, excluded: false },
        { select: 'cycleId' },
      ),
      this.raters.find(
        actor.organizationId,
        { cycleId: { $in: cycleIds } },
        { select: 'cycleId status' },
      ),
    ]);
    return {
      items: items.map((cycle) => {
        const own = raters.filter(
          (rater) => rater.cycleId === String(cycle._id),
        );
        return {
          ...this.brief(cycle),
          subjects: subjects.filter(
            (item) => item.cycleId === String(cycle._id),
          ).length,
          raters: own.length,
          submitted: own.filter((rater) => rater.status === 'submitted').length,
        };
      }),
      meta: meta(total, query.page, query.limit),
    };
  }

  async retrieve(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    const [subjects, raters] = await Promise.all([
      this.subjects.find(actor.organizationId, { cycleId: id }),
      this.raters.find(
        actor.organizationId,
        { cycleId: id },
        { select: 'status subjectId relationship' },
      ),
    ]);
    const active = subjects.filter((item) => !item.excluded);
    const count = (status: string) =>
      raters.filter((rater) => rater.status === status).length;
    return {
      ...cycle,
      questionsLocked: Boolean(cycle.firstResponseAt),
      subjects: active.length,
      excluded: subjects.length - active.length,
      raters: Object.fromEntries(
        [
          'awaiting_approval',
          'waiting',
          'started',
          'submitted',
          'declined',
        ].map((status) => [status, count(status)]),
      ),
      minimumReached: active.filter(
        (item) => this.received(raters, item) >= cycle.minReportResponses,
      ).length,
      reports: {
        toReview: active.filter((item) => item.report === 'to_review').length,
        approved: active.filter((item) => item.report === 'approved').length,
        held: active.filter((item) => item.report === 'held').length,
      },
    };
  }

  async add(actor: Actor, { questionSetId, subjectIds, ...body }: any) {
    const settings = await this.settings.get(actor.organizationId);
    const { feedback360 } = settings;
    const directory = await this.people.directory(actor.organizationId);
    const people = this.pick(directory, subjectIds);
    const draft = {
      ...body,
      questionSet: await this.snapshot(
        actor,
        questionSetId ?? feedback360.defaultQuestionSetId,
      ),
      minReportResponses:
        body.minReportResponses ?? feedback360.minReportResponses,
      minGroupResponses:
        body.minGroupResponses ?? feedback360.minGroupResponses,
      relationships: feedback360.relationships,
      nominations: feedback360.nominations,
      anonymity: feedback360.anonymity,
      release: feedback360.release,
      createdById: actor.id,
    };
    this.checkMinimums(draft, settings);
    await this.checkDates(actor.organizationId, draft);
    const cycle = await this.cycles.create(actor.organizationId, draft);
    await this.addPeople(actor, cycle, people);
    await this.log(actor, cycle, {
      event: 'feedback_cycle_created',
      title: '360 cycle created',
      detail: `${people.length} people`,
    });
    return cycle;
  }

  async update(actor: Actor, id: string, { questionSetId, ...body }: any) {
    const cycle = await this.require(actor.organizationId, id);
    if (!['draft', 'collecting'].includes(cycle.status))
      return conflict('A closed 360 cycle cannot change');
    if (
      cycle.status !== 'draft' &&
      ('minReportResponses' in body || 'minGroupResponses' in body)
    ) {
      return conflict('Minimum responses are fixed once the cycle opens');
    }
    if (questionSetId && cycle.firstResponseAt)
      return conflict(
        'Questions are locked because someone has already responded',
      );
    const next = { ...cycle, ...body };
    this.checkMinimums(next, await this.settings.get(actor.organizationId));
    await this.checkDates(actor.organizationId, next);
    const change = questionSetId
      ? { ...body, questionSet: await this.snapshot(actor, questionSetId) }
      : body;
    const saved = await this.cycles.update(
      actor.organizationId,
      {
        _id: id,
        status: cycle.status,
        ...(questionSetId ? { firstResponseAt: null } : {}),
      },
      change,
    );
    if (!saved)
      return conflict(
        'This cycle has just been changed. Reload it and try again.',
      );
    await this.log(actor, saved, {
      event: 'feedback_cycle_updated',
      title: '360 cycle changed',
      detail: Object.keys(body).join(', ') || 'questions',
    });
    return saved;
  }

  async publish(actor: Actor, id: string, now = new Date()) {
    const cycle = await this.require(actor.organizationId, id);
    if (cycle.closesOn < now)
      return badRequest('The closing date has passed. Change the dates first.');
    if (
      !cycle.questionSet.questions.some(
        (question) => question.type === 'rating',
      )
    )
      return badRequest('The question set has no rated questions');
    const saved = await this.cycles.update(
      actor.organizationId,
      { _id: id, status: 'draft' },
      { status: 'collecting', publishedAt: now },
    );
    if (!saved) return conflict('Only a draft can be opened');
    const [subjects, directory] = await Promise.all([
      this.subjects.find(actor.organizationId, {
        cycleId: id,
        excluded: false,
      }),
      this.people.directory(actor.organizationId),
    ]);
    await this.log(actor, saved, {
      event: 'cycle_opened',
      title: 'Cycle opened',
    });
    await this.announce(actor, saved, subjects, directory);
    return saved;
  }

  /** Closing is final. Reports can only be put together afterwards. */
  async close(actor: Actor | string, id: string, now = new Date()) {
    const organizationId =
      typeof actor === 'string' ? actor : actor.organizationId;
    const saved = await this.cycles.update(
      organizationId,
      { _id: id, status: 'collecting' },
      { status: 'in_review', closedAt: now },
    );
    if (!saved) return conflict('Only an open 360 cycle can be closed');
    await this.log(actor, saved, {
      event: 'cycle_closed',
      title: 'Cycle closed',
    });
    return saved;
  }

  async listActivity(
    actor: Actor,
    query: ActivityQuery & { feedbackCycleId: string },
  ) {
    await this.require(actor.organizationId, query.feedbackCycleId);
    return this.activity.list(
      actor,
      { entity: ActivityEntity.FEEDBACK, entityId: query.feedbackCycleId },
      query,
    );
  }

  /** Averages only. What people wrote never leaves in a bulk file. */
  async export(actor: Actor, id: string) {
    const cycle = await this.require(actor.organizationId, id);
    if (!cycle.closedAt)
      return conflict('Results stay sealed until the cycle closes');
    await this.exports.allow(
      actor,
      await this.settings.get(actor.organizationId),
      { includeRestricted: false },
      {
        entity: ActivityEntity.FEEDBACK,
        entityId: id,
        what: '360 results',
      },
    );
    const subjects = await this.subjects.find(
      actor.organizationId,
      { cycleId: id, excluded: false, 'person.id': { $ne: actor.id } },
      { sort: { 'person.name': 1 } },
    );
    const rows: Record<string, unknown>[] = [];
    const columns = ['employee', 'department', 'responses', 'overall', 'self'];
    for (const subject of subjects) {
      const report = await this.compose(cycle, subject);
      const row: Record<string, unknown> = {
        employee: subject.person.name,
        department: subject.person.department,
        responses: report.responses,
      };
      if (report.ready) {
        row.overall = report.overall;
        row.self = report.selfOverall;
        for (const item of report.competencies) {
          row[item.name] = item.others;
          if (!columns.includes(item.name)) columns.push(item.name);
        }
      }
      rows.push(row);
    }
    return toCsv(cycle.name, rows, columns);
  }

  // ---- Subjects ----

  async listSubjects(
    actor: Actor,
    query: Paging & { feedbackCycleId: string; status?: string },
  ) {
    const cycle = await this.require(
      actor.organizationId,
      query.feedbackCycleId,
    );
    const where: Record<string, any> = { cycleId: query.feedbackCycleId };
    if (!canReadAll(actor))
      where.$or = [
        { 'person.id': actor.id },
        { managerId: actor.id },
        ...departmentClause(actor),
      ];
    const [subjects, raters] = await Promise.all([
      this.subjects.find(actor.organizationId, where, {
        sort: { 'person.name': 1 },
      }),
      this.raters.find(
        actor.organizationId,
        { cycleId: query.feedbackCycleId },
        { select: 'subjectId relationship status' },
      ),
    ]);
    const rows = subjects
      .map((subject) => {
        const own = raters.filter(
          (rater) =>
            rater.subjectId === String(subject._id) &&
            rater.relationship !== 'self',
        );
        const { conversation, reportNote, excludeReason, ...rest } = subject;
        return {
          ...rest,
          ...(canReadAll(actor) && subject.person.id !== actor.id
            ? { reportNote, excludeReason }
            : {}),
          status: this.subjectStatus(cycle, subject, raters),
          raters: own.length,
          awaitingApproval: own.filter(
            (rater) => rater.status === 'awaiting_approval',
          ).length,
          submitted: own.filter((rater) => rater.status === 'submitted').length,
          conversationHeldAt: conversation?.heldAt ?? null,
        };
      })
      .filter(
        (row) =>
          matches(query.search, row.person.name, row.managerName) &&
          (!query.status || row.status === query.status),
      );
    return paginate(rows, query.page, query.limit);
  }

  async addSubjects(
    actor: Actor,
    id: string,
    body: { subjectIds: string[]; reason: string },
  ) {
    const cycle = await this.requireOpen(actor.organizationId, id, [
      'draft',
      'collecting',
    ]);
    const directory = await this.people.directory(actor.organizationId);
    const added = await this.addPeople(
      actor,
      cycle,
      this.pick(directory, body.subjectIds),
    );
    if (cycle.status === 'collecting')
      await this.announce(actor, cycle, added, directory);
    await this.log(actor, cycle, {
      event: 'subject_added',
      title: 'People added',
      detail: `${added.map((item) => item.person.name).join(', ')}. ${body.reason.replace(/_/g, ' ')}`,
    });
    return { added: added.length };
  }

  async excludeSubject(
    actor: Actor,
    subjectId: string,
    body: { reason: string; note: string | null },
  ) {
    const { cycle, subject } = await this.loadSubject(actor, subjectId);
    const saved = await this.subjects.update(
      actor.organizationId,
      { _id: subjectId, excluded: false },
      {
        excluded: true,
        excludeReason: [body.reason, body.note].filter(Boolean).join(': '),
      },
    );
    if (!saved) return conflict('This person is already excluded');
    await this.log(actor, cycle, {
      event: 'subject_excluded',
      title: 'Person excluded',
      detail: body.reason.replace(/_/g, ' '),
      ...this.about(subject),
    });
    return saved;
  }

  async extendSubject(
    actor: Actor,
    subjectId: string,
    body: { dueDate: Date; reason: string },
  ) {
    const { cycle, subject } = await this.loadSubject(actor, subjectId);
    if (cycle.status !== 'collecting')
      return conflict('Only an open 360 cycle can be extended');
    if (body.dueDate <= cycle.closesOn)
      return badRequest('Choose a date after the cycle closes');
    if (endOfDay(body.dueDate) >= cycle.managersAt)
      return badRequest('Choose a date before reports go to managers');
    const saved = await this.subjects.update(
      actor.organizationId,
      { _id: subjectId },
      { dueDate: body.dueDate },
    );
    await this.log(actor, cycle, {
      event: 'subject_extended',
      title: 'Closing date extended',
      detail: `${body.dueDate.toDateString()}. ${body.reason}`,
      ...this.about(subject),
    });
    return saved;
  }

  // ---- Raters ----

  async listRaters(
    actor: Actor,
    query: Paging & {
      feedbackCycleId: string;
      subjectId?: string;
      relationship?: string;
      status?: string;
    },
  ) {
    const cycle = await this.require(
      actor.organizationId,
      query.feedbackCycleId,
    );
    const where: Record<string, any> = { cycleId: query.feedbackCycleId };
    if (query.subjectId) where.subjectId = query.subjectId;
    if (query.relationship) where.relationship = query.relationship;
    if (query.status)
      where.status =
        query.status === 'no_reply' ? { $in: PENDING } : query.status;
    if (!canReadAll(actor)) {
      const visible = await this.subjects.find(
        actor.organizationId,
        {
          cycleId: query.feedbackCycleId,
          $or: [
            { 'person.id': actor.id },
            { managerId: actor.id },
            ...departmentClause(actor),
          ],
        },
        { select: '_id' },
      );
      const allowed = visible.map((item) => String(item._id));
      where.subjectId = query.subjectId
        ? { $in: allowed.filter((item) => item === query.subjectId) }
        : { $in: allowed };
    }
    const raters = await this.raters.find(actor.organizationId, where, {
      sort: { 'rater.name': 1 },
    });
    const rows = raters
      .filter((item) =>
        matches(query.search, item.rater.name, item.subject.name),
      )
      // A person sees who they nominated, never who has or has not answered.
      .map((item) =>
        item.subject.id === actor.id
          ? {
              ...item,
              status:
                item.status === 'awaiting_approval' ? item.status : 'approved',
              declineReason: null,
              updatedAt: undefined,
            }
          : {
              ...item,
              status:
                cycle.closedAt && PENDING.includes(item.status)
                  ? 'no_reply'
                  : item.status,
            },
      )
      .filter((item) => !(query.status && item.subject.id === actor.id));
    return paginate(rows, query.page, query.limit);
  }

  async nominate(
    actor: Actor,
    subjectId: string,
    nominated: { personId: string; relationship: Relationship }[],
  ) {
    const { cycle, subject } = await this.loadSubject(actor, subjectId);
    if (cycle.status !== 'collecting')
      return conflict('Raters can only be chosen while the cycle is open');
    const isSubject = subject.person.id === actor.id;
    const isManager = subject.managerId === actor.id;
    if (isSubject) {
      if (cycle.nominations !== 'employee_nominates')
        return forbidden('Your raters are chosen for you in this cycle');
      if (endOfDay(cycle.nominationsDue) < new Date())
        return conflict('The time to nominate raters has passed');
    } else if (!actor.isAdmin && !isManager)
      return forbidden('You cannot choose raters for this person');
    else if (!actor.isAdmin && cycle.nominations === 'hr_nominates')
      return forbidden('HR chooses the raters in this cycle');

    const directory = await this.people.directory(actor.organizationId);
    const current = await this.raters.find(actor.organizationId, { subjectId });
    const people = nominated.map(({ personId, relationship }) => {
      const person = directory.requireEmployee(personId, 'rater');
      if (person.id === subject.person.id)
        return badRequest('A person cannot be their own rater');
      if (current.some((item) => item.rater.id === person.id))
        return badRequest(`${person.name} is already a rater`);
      if (!cycle.relationships.includes(relationship))
        return badRequest(
          `This cycle does not use ${relationship.replace(/_/g, ' ')} raters`,
        );
      if (
        relationship === 'direct_report' &&
        person.managerId !== subject.person.id
      ) {
        return badRequest(
          `${person.name} does not report to ${subject.person.name}`,
        );
      }
      return { person, relationship };
    });
    for (const [relationship, limit] of Object.entries(RATER_LIMITS)) {
      const total = [
        ...current.filter((item) => item.status !== 'declined'),
        ...people,
      ].filter((item) => item.relationship === relationship).length;
      if (total > limit.max)
        return badRequest(
          `At most ${limit.max} ${relationship.replace(/_/g, ' ')} raters`,
        );
    }

    const status = isSubject
      ? ('awaiting_approval' as const)
      : ('waiting' as const);
    let saved: StoredRater[];
    try {
      saved = await this.raters.createMany(
        actor.organizationId,
        people.map(({ person, relationship }) => ({
          cycleId: subject.cycleId,
          subjectId,
          subject: subject.person,
          rater: personRef(person),
          relationship,
          status,
          addedById: actor.id,
        })),
      );
    } catch (error) {
      if (isDuplicateKey(error))
        return conflict('One of these people has just been added');
      throw error;
    }
    await this.log(actor, cycle, {
      event: 'raters_nominated',
      title: 'Raters chosen',
      detail: `${saved.length} raters`,
      ...this.about(subject),
    });
    if (isSubject) {
      await this.notify.send(actor, [directory.get(subject.managerId)], {
        title: `${subject.person.name} chose their 360 raters`,
        message: 'Please approve or reject them.',
        entityId: subject.cycleId,
        design: (options) =>
          buildEmail(
            'FB-02',
            {
              employee: subject.person.name,
              raters: saved.length,
              due_date: cycle.nominationsDue,
            },
            options,
          ),
      });
    } else await this.ask(actor, cycle, saved, directory);
    return saved;
  }

  async approveRaters(
    actor: Actor,
    subjectId: string,
    body: { raterIds: string[]; reason: string | null },
  ) {
    const { cycle, subject } = await this.loadApprover(
      actor,
      subjectId,
      body.reason,
    );
    const all = await this.raters.find(actor.organizationId, { subjectId });
    const chosen = all.filter(
      (item) =>
        body.raterIds.includes(String(item._id)) &&
        item.status === 'awaiting_approval',
    );
    if (!chosen.length)
      return conflict('None of these raters are waiting for approval');
    const peers = [
      ...chosen,
      ...all.filter((item) =>
        ['waiting', 'started', 'submitted'].includes(item.status),
      ),
    ].filter((item) => item.relationship === 'peer').length;
    if (peers < RATER_LIMITS.peer!.min)
      return badRequest(`Approve at least ${RATER_LIMITS.peer!.min} peers`);
    await this.raters.updateMany(
      actor.organizationId,
      {
        _id: { $in: chosen.map((item) => item._id) },
        status: 'awaiting_approval',
      },
      { $set: { status: 'waiting' } },
    );
    await this.log(actor, cycle, {
      event: 'nominations_approved',
      title: 'Nominations approved',
      detail: [`${chosen.length} raters`, body.reason]
        .filter(Boolean)
        .join('. '),
      ...this.about(subject),
    });
    await this.ask(
      actor,
      cycle,
      chosen,
      await this.people.directory(actor.organizationId),
    );
    return { approved: chosen.length };
  }

  async rejectRater(actor: Actor, raterId: string, reason: string) {
    const rater = await this.requireRater(actor, raterId);
    const { cycle, subject } = await this.loadApprover(
      actor,
      rater.subjectId,
      reason,
    );
    const removed = await this.raters.remove(actor.organizationId, {
      _id: raterId,
      status: 'awaiting_approval',
    });
    if (!removed) return conflict('This rater is not waiting for approval');
    await this.log(actor, cycle, {
      event: 'nomination_rejected',
      title: 'Nomination rejected',
      detail: `${rater.rater.name}: ${reason.replace(/_/g, ' ')}`,
      ...this.about(subject),
    });
    await this.notify.send(
      actor,
      [
        (await this.people.directory(actor.organizationId)).get(
          subject.person.id,
        ),
      ],
      {
        title: 'Please choose another 360 rater',
        message: `${rater.rater.name} was not approved: ${reason.replace(/_/g, ' ')}.`,
        entityId: subject.cycleId,
      },
    );
    return { rejected: true };
  }

  async removeRater(actor: Actor, raterId: string, reason: string) {
    const rater = await this.requireRater(actor, raterId);
    const { cycle, subject } = await this.loadSubject(actor, rater.subjectId);
    if (
      subject.person.id === actor.id ||
      (!actor.isAdmin && subject.managerId !== actor.id)
    )
      return forbidden('You cannot remove this rater');
    if (cycle.status !== 'collecting')
      return conflict('This 360 cycle is closed');
    if (['self', 'line_manager'].includes(rater.relationship))
      return badRequest('The person and their line manager always take part');
    const removed = await this.raters.remove(actor.organizationId, {
      _id: raterId,
      status: { $ne: 'submitted' },
    });
    if (!removed)
      return conflict('A rater who has responded cannot be removed');
    await this.responses.remove(actor.organizationId, { raterId });
    await this.log(actor, cycle, {
      event: 'rater_removed',
      title: 'Rater removed',
      detail: `${rater.rater.name}: ${reason.replace(/_/g, ' ')}`,
      ...this.about(subject),
    });
    return { removed: true };
  }

  async toChase(
    actor: Actor,
    query: Paging & { feedbackCycleId: string; status?: string },
  ) {
    const cycle = await this.require(
      actor.organizationId,
      query.feedbackCycleId,
    );
    const waiting = await this.raters.find(
      actor.organizationId,
      { cycleId: query.feedbackCycleId, status: { $in: PENDING } },
      { sort: { 'rater.name': 1 } },
    );
    const rows = waiting.filter(
      (item) =>
        matches(query.search, item.rater.name, item.subject.name) &&
        (!query.status || item.status === query.status),
    );
    return {
      ...paginate(rows, query.page, query.limit),
      closesOn: cycle.closesOn,
      daysLeft: daysBetween(new Date(), endOfDay(cycle.closesOn)),
    };
  }

  async remind(
    actor: Actor,
    id: string,
    body: { raterIds?: string[]; message: string | null },
  ) {
    const cycle = await this.requireOpen(actor.organizationId, id, [
      'collecting',
    ]);
    const where: Record<string, any> = {
      cycleId: id,
      status: { $in: PENDING },
    };
    if (body.raterIds) where._id = { $in: body.raterIds };
    const waiting = await this.raters.find(actor.organizationId, where, {
      select: 'rater subject relationship',
    });
    const directory = await this.people.directory(actor.organizationId);
    const people = waiting.flatMap(
      (item) => directory.get(item.rater.id) ?? [],
    );
    const sent = await this.notify.remind(actor, `feedback:${id}`, people, {
      title: `Your feedback for ${cycle.name} is due`,
      message:
        body.message ??
        `Please finish your feedback by ${cycle.closesOn.toDateString()}.`,
      entityId: id,
      design: (options, person) => {
        const [only, ...more] = waiting.filter(
          (item) => item.rater.id === person.id,
        );
        // The design is about one colleague, not several, and not yourself.
        if (!only || more.length || only.relationship === 'self') return null;
        return buildEmail(
          'FB-04',
          {
            employee: only.subject.name,
            due_date: cycle.closesOn,
            duration: null,
            admin_note:
              body.message ??
              `Please finish your feedback by ${longDate(cycle.closesOn)}.`,
          },
          options,
        );
      },
    });
    await this.log(actor, cycle, {
      event: 'reminder_sent',
      title: 'Reminder sent',
      detail: `${sent.length} people`,
    });
    return {
      sent: sent.length,
      remindedToday:
        new Set(people.map((person) => person.id)).size - sent.length,
    };
  }

  // ---- Giving feedback ----

  async myRequests(actor: Actor, query: Paging) {
    const raters = await this.raters.find(
      actor.organizationId,
      { 'rater.id': actor.id, status: { $ne: 'awaiting_approval' } },
      { sort: { createdAt: -1 } },
    );
    const cycles = await this.cycles.find(actor.organizationId, {
      _id: { $in: [...new Set(raters.map((item) => item.cycleId))] },
      status: { $ne: 'draft' },
    });
    const [subjects, responses] = await Promise.all([
      this.subjects.find(actor.organizationId, {
        _id: { $in: raters.map((item) => item.subjectId) },
      }),
      this.responses.find(actor.organizationId, {
        raterId: { $in: raters.map((item) => String(item._id)) },
      }),
    ]);
    const rows = raters.flatMap((rater) => {
      const cycle = cycles.find((item) => String(item._id) === rater.cycleId);
      const subject = subjects.find(
        (item) => String(item._id) === rater.subjectId,
      );
      if (
        !cycle ||
        !subject ||
        subject.excluded ||
        !matches(query.search, rater.subject.name)
      )
        return [];
      return [
        {
          raterId: String(rater._id),
          cycle: { id: rater.cycleId, name: cycle.name, status: cycle.status },
          subject: rater.subject,
          relationship: rater.relationship,
          status: rater.status,
          dueDate: subject.dueDate ?? cycle.closesOn,
          anonymous:
            rater.relationship !== 'self' &&
            !(
              rater.relationship === 'line_manager' &&
              cycle.anonymity === 'except_line_manager'
            ),
          questions: cycle.questionSet.questions,
          answers:
            responses.find((item) => item.raterId === String(rater._id))
              ?.answers ?? [],
        },
      ];
    });
    return paginate(rows, query.page, query.limit);
  }

  async saveResponse(actor: Actor, raterId: string, answers: Answer[]) {
    const { rater } = await this.loadRequest(actor, raterId, answers);
    await this.respond(actor, rater, answers, 'started');
    return { saved: true };
  }

  async submitResponse(actor: Actor, raterId: string, answers: Answer[]) {
    const { cycle, rater } = await this.loadRequest(actor, raterId, answers);
    const missing = cycle.questionSet.questions.filter((question) => {
      const answer = answers.find((item) => item.questionId === question.id);
      return (
        question.required &&
        (question.type === 'rating' ? answer?.rating == null : !answer?.text)
      );
    });
    if (missing.length)
      return badRequest(`${missing.length} required questions have no answer`);
    await this.respond(actor, rater, answers, 'submitted');
    return { submitted: true };
  }

  async declineRequest(actor: Actor, raterId: string, reason: string) {
    const { cycle, rater } = await this.loadRequest(actor, raterId, []);
    if (rater.relationship === 'self')
      return badRequest('You cannot decline your own self-assessment');
    const saved = await this.raters.update(
      actor.organizationId,
      { _id: raterId, status: { $in: PENDING } },
      { status: 'declined', declineReason: reason },
    );
    if (!saved) return conflict('You have already answered this request');
    await this.responses.remove(actor.organizationId, { raterId });
    await this.log(actor, cycle, {
      event: 'feedback_declined',
      title: 'Feedback declined',
      affectedId: rater.subject.id,
      affectedName: rater.subject.name,
      restricted: true,
    });
    return { declined: true };
  }

  // ---- Reports ----

  async report(actor: Actor, subjectId: string, now = new Date()) {
    const { cycle, subject } = await this.loadSubject(actor, subjectId, true);
    if (!cycle.closedAt)
      return conflict('Results stay sealed until the cycle closes');
    if (subject.excluded)
      return conflict('This person was excluded from the cycle');
    const role =
      subject.person.id === actor.id
        ? 'subject'
        : canReadAll(actor)
          ? 'admin'
          : 'manager';
    if (role !== 'admin' && !(await this.isOut(cycle, subject, role, now)))
      return conflict('This report has not been released yet');
    const report = await this.compose(cycle, subject);
    return {
      subject: subject.person,
      cycle: this.brief(cycle),
      status: subject.report,
      reportNote: role === 'admin' ? subject.reportNote : null,
      report,
      conversation: subject.conversation,
    };
  }

  async johari(actor: Actor, subjectId: string) {
    const { report } = await this.report(actor, subjectId);
    return report.ready
      ? johariWindow(report)
      : conflict(
          `${report.needed} responses are needed. There are ${report.responses}.`,
        );
  }

  async approveReport(actor: Actor, subjectId: string) {
    const { cycle, subject } = await this.loadReview(actor, subjectId);
    const report = await this.compose(cycle, subject);
    if (!report.ready)
      return badRequest(
        `${report.needed} responses are needed. There are ${report.responses}.`,
      );
    const saved = await this.subjects.update(
      actor.organizationId,
      { _id: subjectId, report: { $ne: 'approved' } },
      { report: 'approved', reportNote: null },
    );
    if (!saved) return conflict('This report is already approved');
    await this.log(actor, cycle, {
      event: 'report_approved',
      title: 'Report approved',
      ...this.about(subject),
    });
    return { approved: true };
  }

  async approveAll(actor: Actor, id: string) {
    const cycle = await this.requireOpen(actor.organizationId, id, [
      'in_review',
    ]);
    const waiting = await this.subjects.find(actor.organizationId, {
      cycleId: id,
      excluded: false,
      report: 'to_review',
      'person.id': { $ne: actor.id },
    });
    const ready: StoredSubject[] = [];
    for (const subject of waiting)
      if ((await this.compose(cycle, subject)).ready) ready.push(subject);
    await this.subjects.updateMany(
      actor.organizationId,
      { _id: { $in: ready.map((item) => item._id) }, report: 'to_review' },
      { $set: { report: 'approved' } },
    );
    await this.log(actor, cycle, {
      event: 'report_approved',
      title: 'Reports approved',
      detail: `${ready.length} reports`,
    });
    return {
      approved: ready.length,
      tooFewResponses: waiting.length - ready.length,
    };
  }

  /** Holds a report back. Not possible once managers can read it. */
  async pullBack(
    actor: Actor,
    subjectId: string,
    reason: string,
    now = new Date(),
  ) {
    const { cycle, subject } = await this.loadReview(actor, subjectId);
    if (subject.report === 'approved' && cycle.managersAt <= now)
      return conflict('The manager can already read this report');
    await this.subjects.update(
      actor.organizationId,
      { _id: subjectId },
      { report: 'held', reportNote: reason },
    );
    await this.log(actor, cycle, {
      event: 'report_held',
      title: 'Report held back',
      detail: reason,
      restricted: true,
      ...this.about(subject),
    });
    return { held: true };
  }

  async logConversation(
    actor: Actor,
    subjectId: string,
    body: {
      heldAt: Date;
      notes: string | null;
      goals: string[];
      followUp: boolean;
    },
  ) {
    const { cycle, subject } = await this.loadSubject(actor, subjectId);
    if (subject.managerId !== actor.id || subject.person.id === actor.id)
      return forbidden('Only the line manager can log this conversation');
    if (!(await this.isOut(cycle, subject, 'manager', new Date())))
      return conflict('This report has not been released yet');
    const conversation = { ...body, loggedById: actor.id };
    await this.subjects.update(
      actor.organizationId,
      { _id: subjectId },
      { conversation },
    );
    await this.log(actor, cycle, {
      event: 'conversation_held',
      title: 'Conversation held',
      detail: `${body.goals.length} goals agreed`,
      ...this.about(subject),
    });
    return conversation;
  }

  // ---- Job ----

  async runDates(now: Date): Promise<void> {
    for (const cycle of await this.cycles.findAcrossOrganizations({
      status: 'collecting',
      closesOn: { $lt: now },
    })) {
      if (endOfDay(cycle.closesOn) > now) continue;
      const later = await this.subjects.count(cycle.organizationId, {
        cycleId: String(cycle._id),
        excluded: false,
        dueDate: { $gt: new Date(now.getTime() - 86_400_000) },
      });
      if (!later)
        await this.close(cycle.organizationId, String(cycle._id), now);
    }
    for (const cycle of await this.cycles.findAcrossOrganizations({
      status: 'in_review',
      managersAt: { $lte: now },
    })) {
      const cycleId = String(cycle._id);
      const subjects = await this.subjects.find(cycle.organizationId, {
        cycleId,
        excluded: false,
        report: 'approved',
      });
      const directory = await this.people.directory(cycle.organizationId, now);
      const once = 3650 * 86_400_000;
      const settings = await this.settings.get(cycle.organizationId);
      for (const subject of subjects) {
        const manager = directory.get(subject.managerId);
        const person = directory.get(subject.person.id);
        if (manager && (await this.isOut(cycle, subject, 'manager', now))) {
          await this.notify.remind(
            cycle.organizationId,
            `report-manager:${String(subject._id)}`,
            [manager],
            {
              title: `The 360 report for ${subject.person.name} is ready`,
              message: `Please read it before you talk. They can see it from ${cycle.subjectsAt.toDateString()}.`,
              entityId: cycleId,
              design: (options) =>
                buildEmail(
                  'FB-07',
                  {
                    employee: subject.person.name,
                    employee_first: subject.person.name.split(' ')[0]!,
                    release_date: cycle.subjectsAt,
                  },
                  options,
                ),
            },
            once,
            now,
          );
        }
        if (person && (await this.isOut(cycle, subject, 'subject', now))) {
          await this.notify.remind(
            cycle.organizationId,
            `report-subject:${String(subject._id)}`,
            [person],
            {
              title: 'Your 360 report is ready',
              message: `You can now read your report for ${cycle.name}.`,
              entityId: cycleId,
              design: (options) =>
                buildEmail(
                  'FB-06',
                  { manager: subject.managerName, talk_date: null },
                  options,
                ),
            },
            once,
            now,
          );
          await this.suggestPlan(cycle, subject, person, settings, now);
        }
      }
      const unfinished = await this.subjects.count(cycle.organizationId, {
        cycleId,
        excluded: false,
        report: { $ne: 'approved' },
      });
      const lastOut = subjects.length
        ? await this.isOut(cycle, subjects[0]!, 'subject', now)
        : true;
      if (cycle.subjectsAt <= now && !unfinished && lastOut) {
        await this.cycles.update(
          cycle.organizationId,
          { _id: cycle._id, status: 'in_review' },
          { status: 'completed' },
        );
      }
    }
  }

  /** Suggests a development plan to someone who has none, once per report. */
  private async suggestPlan(
    cycle: StoredCycle,
    subject: StoredSubject,
    person: Person,
    { developmentPlans }: Settings,
    now: Date,
  ): Promise<void> {
    if (!developmentPlans.suggestAfter360) return;
    const own = { 'person.id': person.id };
    if (
      await this.plans.count(cycle.organizationId, { ...own, status: 'active' })
    )
      return;
    if (
      !developmentPlans.continueDuringImprovementPlan &&
      (await this.improvementPlans.count(cycle.organizationId, {
        ...own,
        live: true,
      }))
    )
      return;
    await this.notify.remind(
      cycle.organizationId,
      `report-plan:${String(subject._id)}`,
      [person],
      {
        title: 'Turn your 360 report into a development plan',
        message: `Pick one or two things from your ${cycle.name} report to work on, and agree them with your manager.`,
        entityId: cycle._id,
      },
      3650 * 86_400_000,
      now,
    );
  }

  // ---- Inside ----

  private async require(
    organizationId: string,
    id: string,
  ): Promise<StoredCycle> {
    return (
      (await this.cycles.findById(organizationId, id)) ??
      notFound('360 cycle not found')
    );
  }

  private async requireOpen(
    organizationId: string,
    id: string,
    statuses: FeedbackStatus[],
  ): Promise<StoredCycle> {
    const cycle = await this.require(organizationId, id);
    return statuses.includes(cycle.status)
      ? cycle
      : conflict(`This 360 cycle is ${cycle.status.replace(/_/g, ' ')}`);
  }

  /** An HOD only reads: pass `read` where nothing is changed. */
  private async loadSubject(actor: Actor, subjectId: string, read = false) {
    const subject =
      (await this.subjects.findById(actor.organizationId, subjectId)) ??
      notFound('Person not found in this 360 cycle');
    if (
      !canReadAll(actor) &&
      ![subject.person.id, subject.managerId].includes(actor.id) &&
      !(read && canReadPerson(actor, subject.person.id))
    )
      return forbidden('You cannot see this person’s 360');
    return {
      subject,
      cycle: await this.require(actor.organizationId, subject.cycleId),
    };
  }

  private async loadReview(actor: Actor, subjectId: string) {
    const loaded = await this.loadSubject(actor, subjectId);
    if (loaded.subject.person.id === actor.id)
      return forbidden('Someone else has to review your report');
    if (loaded.cycle.status !== 'in_review')
      return conflict(
        'Reports are reviewed after the cycle closes and before it completes',
      );
    if (loaded.subject.excluded)
      return conflict('This person was excluded from the cycle');
    return loaded;
  }

  private async loadApprover(
    actor: Actor,
    subjectId: string,
    reason: string | null,
  ) {
    const loaded = await this.loadSubject(actor, subjectId);
    if (loaded.cycle.status !== 'collecting')
      return conflict('This 360 cycle is not open');
    if (loaded.subject.person.id === actor.id)
      return forbidden('You cannot approve your own raters');
    if (loaded.subject.managerId === actor.id) return loaded;
    if (!actor.isAdmin)
      return forbidden('Only the line manager approves raters');
    return reason
      ? loaded
      : badRequest('Say why you are approving for the line manager');
  }

  private async requireRater(
    actor: Actor,
    raterId: string,
  ): Promise<StoredRater> {
    return (
      (await this.raters.findById(actor.organizationId, raterId)) ??
      notFound('Rater not found')
    );
  }

  private async loadRequest(
    actor: Actor,
    raterId: string,
    answers: Answer[],
    now = new Date(),
  ) {
    const rater = await this.requireRater(actor, raterId);
    if (rater.rater.id !== actor.id)
      return forbidden('This request was sent to someone else');
    if (rater.status === 'awaiting_approval')
      return notFound('Rater not found');
    if (!PENDING.includes(rater.status))
      return conflict(`You have already ${rater.status} this request`);
    const [cycle, subject] = await Promise.all([
      this.require(actor.organizationId, rater.cycleId),
      this.subjects.findById(actor.organizationId, rater.subjectId),
    ]);
    if (cycle.status !== 'collecting' || !subject || subject.excluded)
      return conflict('This 360 is closed');
    if (endOfDay(subject.dueDate ?? cycle.closesOn) < now)
      return conflict('The time to respond has passed');
    for (const answer of answers) {
      const question =
        cycle.questionSet.questions.find(
          (item) => item.id === answer.questionId,
        ) ?? badRequest('The questions have changed. Reload the page.');
      if (
        question.type === 'rating'
          ? answer.text !== null
          : answer.rating !== null
      ) {
        badRequest(
          question.type === 'rating'
            ? 'A rated question takes a rating, not text'
            : 'A written question takes text, not a rating',
        );
      }
    }
    return { cycle, rater };
  }

  private async respond(
    actor: Actor,
    rater: StoredRater,
    answers: Answer[],
    status: 'started' | 'submitted',
  ): Promise<void> {
    const raterId = String(rater._id);
    // Lock the questions before anything is stored against them.
    const locked = await this.cycles.update(
      actor.organizationId,
      { _id: rater.cycleId, status: 'collecting', firstResponseAt: null },
      { firstResponseAt: new Date() },
    );
    if (locked)
      await this.log(actor.organizationId, locked, {
        event: 'question_set_locked',
        title: 'Question set locked',
      });
    const cycle =
      locked ?? (await this.require(actor.organizationId, rater.cycleId));
    if (
      answers.some(
        (answer) =>
          !cycle.questionSet.questions.some(
            (question) => question.id === answer.questionId,
          ),
      )
    ) {
      return conflict('The questions have changed. Reload the page.');
    }
    await this.responses.write(
      actor.organizationId,
      {
        id: raterId,
        cycleId: rater.cycleId,
        subjectId: rater.subjectId,
        relationship: rater.relationship,
      },
      answers,
      status === 'submitted' ? new Date() : null,
    );
    const saved = await this.raters.update(
      actor.organizationId,
      { _id: raterId, status: { $in: PENDING } },
      { status },
    );
    if (!saved) conflict('This request has already been answered');
  }

  private async compose(cycle: StoredCycle, subject: StoredSubject) {
    const [responses, competencies] = await Promise.all([
      this.responses.find(cycle.organizationId, {
        subjectId: String(subject._id),
        submittedAt: { $ne: null },
      }),
      this.competencies.find(cycle.organizationId),
    ]);
    return buildReport(
      responses,
      cycle.questionSet.questions,
      new Map(competencies.map((item) => [String(item._id), item.name])),
      cycle,
    );
  }

  /** Whether a report has reached the manager or the person themselves. */
  private async isOut(
    cycle: StoredCycle,
    subject: FeedbackSubject,
    role: 'manager' | 'subject',
    now: Date,
  ): Promise<boolean> {
    if (
      subject.report !== 'approved' ||
      (role === 'manager' ? cycle.managersAt : cycle.subjectsAt) > now
    )
      return false;
    if (cycle.release !== 'with_final_results' || !cycle.appraisalCycleId)
      return true;
    const appraisalCycle = await this.appraisalCycles.findById(
      cycle.organizationId,
      cycle.appraisalCycleId,
    );
    return Boolean(
      appraisalCycle &&
      (role === 'manager'
        ? managersCanSee(appraisalCycle, now)
        : employeesCanSee(appraisalCycle, now)),
    );
  }

  private received(
    raters: Pick<FeedbackRater, 'subjectId' | 'relationship' | 'status'>[],
    subject: StoredSubject,
  ): number {
    return raters.filter(
      (item) =>
        item.subjectId === String(subject._id) &&
        item.relationship !== 'self' &&
        item.status === 'submitted',
    ).length;
  }

  private subjectStatus(
    cycle: StoredCycle,
    subject: StoredSubject,
    raters: StoredRater[],
  ): string {
    if (subject.excluded) return 'excluded';
    if (cycle.status === 'collecting')
      return this.received(raters, subject) >= cycle.minReportResponses
        ? 'minimum_reached'
        : 'more_needed';
    if (cycle.status === 'in_review') return subject.report;
    if (cycle.status === 'completed') {
      if (!subject.conversation || subject.conversation.followUp)
        return 'follow_up';
      return subject.conversation.goals.length
        ? 'goals_agreed'
        : 'no_goals_agreed';
    }
    const chosen = raters.some(
      (item) =>
        item.subjectId === String(subject._id) &&
        RATER_LIMITS[item.relationship],
    );
    return chosen ? 'raters_chosen' : 'not_started';
  }

  private pick(directory: Directory, ids: string[]): Person[] {
    return [
      ...new Map(
        ids
          .map((id) => directory.requireEmployee(id))
          .map((person) => [person.id, person]),
      ).values(),
    ];
  }

  /** Adds people with the two raters everyone has: themselves and their manager. */
  private async addPeople(
    actor: Actor,
    cycle: StoredCycle,
    people: Person[],
  ): Promise<StoredSubject[]> {
    const cycleId = String(cycle._id);
    const known = await this.subjects.find(
      actor.organizationId,
      { cycleId, 'person.id': { $in: people.map((person) => person.id) } },
      { select: 'person' },
    );
    if (known.length)
      return conflict(
        `${known.map((item) => item.person.name).join(', ')} are already in this cycle`,
      );
    const directory = await this.people.directory(actor.organizationId);
    const saved = await this.subjects.createMany(
      actor.organizationId,
      people.map((person) => ({
        cycleId,
        person: personRef(person),
        managerId: person.managerId,
        managerName: person.managerName,
      })),
    );
    await this.raters.createMany(
      actor.organizationId,
      saved.flatMap((subject) => {
        const base = {
          cycleId,
          subjectId: String(subject._id),
          subject: subject.person,
          status: 'waiting' as const,
          addedById: actor.id,
        };
        const manager = directory.get(subject.managerId);
        return [
          { ...base, rater: subject.person, relationship: 'self' as const },
          ...(manager && cycle.relationships.includes('line_manager')
            ? [
                {
                  ...base,
                  rater: personRef(manager),
                  relationship: 'line_manager' as const,
                },
              ]
            : []),
        ];
      }),
    );
    return saved;
  }

  private async announce(
    actor: Actor,
    cycle: StoredCycle,
    subjects: StoredSubject[],
    directory: Directory,
  ): Promise<void> {
    const byEmployee = cycle.nominations === 'employee_nominates';
    await this.notify.send(
      actor,
      subjects.map((item) => directory.get(item.person.id)),
      {
        title: `${cycle.name} has opened`,
        message: byEmployee
          ? `Choose your raters by ${cycle.nominationsDue.toDateString()} and complete your own assessment by ${cycle.closesOn.toDateString()}.`
          : `Complete your own assessment by ${cycle.closesOn.toDateString()}.`,
        entityId: cycle._id,
        design: (options, person) =>
          byEmployee
            ? buildEmail(
                'FB-01',
                {
                  min_raters: RATER_LIMITS.peer!.min,
                  due_date: cycle.nominationsDue,
                  manager: subjects.find((item) => item.person.id === person.id)
                    ?.managerName,
                },
                {
                  ...options,
                  extra: [
                    `Please also complete your own assessment by ${longDate(cycle.closesOn)}.`,
                  ],
                },
              )
            : null,
      },
    );
    await this.notify.send(
      actor,
      subjects.map((item) => directory.get(item.managerId)),
      {
        title: `${cycle.name} has opened for your team`,
        message: `Give your feedback by ${cycle.closesOn.toDateString()}.`,
        entityId: cycle._id,
      },
    );
  }

  private ask(
    actor: Actor,
    cycle: StoredCycle,
    raters: StoredRater[],
    directory: Directory,
  ) {
    return this.notify.send(
      actor,
      raters.map((item) => directory.get(item.rater.id)),
      {
        title: `Your feedback is needed for ${cycle.name}`,
        message: `Please answer by ${cycle.closesOn.toDateString()}. Your name is not shown with your answers.`,
        entityId: cycle._id,
        design: (options, person) => {
          const [only, ...more] = raters.filter(
            (item) => item.rater.id === person.id,
          );
          if (!only || more.length || only.relationship === 'self') return null;
          // A line manager's answers can be named, so nothing is promised.
          const hidden =
            only.relationship !== 'line_manager' ||
            cycle.anonymity === 'all_hidden';
          return buildEmail(
            'FB-03',
            {
              employee: only.subject.name,
              due_date: cycle.closesOn,
              duration: null,
              anonymity: hidden
                ? 'Your name is not shown with your answers.'
                : null,
            },
            options,
          );
        },
      },
    );
  }

  private async snapshot(actor: Actor, questionSetId: string | null) {
    if (!questionSetId) return badRequest('Choose a question set');
    const set = await this.questionSets.require(
      actor.organizationId,
      questionSetId,
    );
    if (set.status !== 'published')
      return badRequest('Choose a published question set');
    return { id: questionSetId, name: set.name, questions: set.questions };
  }

  private checkMinimums(
    cycle: Pick<FeedbackCycle, 'minReportResponses' | 'minGroupResponses'>,
    settings: Settings,
  ): void {
    const { minReportResponses, minGroupResponses } = settings.feedback360;
    if (
      cycle.minReportResponses < minReportResponses ||
      cycle.minGroupResponses < minGroupResponses
    ) {
      badRequest(
        `A report needs at least ${minReportResponses} responses, and a group at least ${minGroupResponses}`,
      );
    }
  }

  private async checkDates(
    organizationId: string,
    cycle: Omit<FeedbackCycle, 'organizationId'>,
  ): Promise<void> {
    if (!(
      cycle.nominationsDue < cycle.closesOn &&
      endOfDay(cycle.closesOn) < cycle.managersAt &&
      cycle.managersAt <= cycle.subjectsAt
    )) {
      return badRequest(
        'Dates must run in order: nominations, closing, managers, then employees',
      );
    }
    if (!cycle.appraisalCycleId) return;
    const linked =
      (await this.appraisalCycles.findById(
        organizationId,
        cycle.appraisalCycleId,
      )) ?? badRequest('Appraisal cycle not found');
    const review = stageOf(linked, STAGE.MANAGER);
    if (
      cycle.release === 'after_manager_review' &&
      review &&
      cycle.managersAt <= endOfDay(review.endDate)
    ) {
      badRequest(
        `Reports go out after the manager review closes on ${review.endDate.toDateString()}, so they cannot sway it`,
      );
    }
  }

  private brief(cycle: StoredCycle) {
    const { questionSet, organizationId: _organizationId, ...rest } = cycle;
    return {
      ...rest,
      questionSet: {
        id: questionSet.id,
        name: questionSet.name,
        questions: questionSet.questions.length,
      },
    };
  }

  private about(subject: StoredSubject) {
    return { affectedId: subject.person.id, affectedName: subject.person.name };
  }

  private log(
    actor: Actor | string,
    cycle: StoredCycle,
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    return this.activity.record(actor, {
      entity: ActivityEntity.FEEDBACK,
      entityId: cycle._id,
      ...entry,
    });
  }
}
