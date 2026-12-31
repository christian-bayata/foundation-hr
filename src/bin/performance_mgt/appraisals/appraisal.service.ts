import { Injectable, OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { buildEmail } from '../../../email/email';
import { CalibrationSession } from '../calibration/session.schema';
import {
  DiscussionRepository,
  BandMoveRepository,
  SessionRepository,
} from '../calibration/session.repository';
import {
  currentStage,
  dueDate,
  employeesCanSee,
  hasOpened,
  managersCanSee,
  stageOf,
} from '../cycles/cycle.rules';
import { Cycle, STAGE } from '../cycles/cycle.schema';
import { CycleRepository } from '../cycles/cycle.repository';
import { CycleService } from '../cycles/cycle.service';
import { GoalRepository } from '../goals/goal.repository';
import type { Settings } from '../settings/settings.defaults';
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
import { PeopleService } from '../shared/people/people.service';
import type { Stored } from '../shared/repository/org.repository';
import { badRequest, conflict, forbidden, notFound } from '../shared/util/fail';
import { matches, paginate, round, toCsv } from '../shared/util/format';
import { bandFor } from '../shared/util/scoring';
import type { Paging } from '../shared/util/validation';
import { AppealRepository, AppraisalRepository } from './appraisal.repository';
import {
  buildReview,
  present,
  missingEvidence,
  reviewGaps,
  ReviewInput,
  scoreReview,
  Viewer,
  viewerOf,
} from './appraisal.rules';
import type { Appraisal, Review } from './appraisal.schema';

type StoredAppraisal = Stored<Appraisal>;
type StoredCycle = Stored<Cycle>;
export interface Loaded {
  appraisal: StoredAppraisal;
  cycle: StoredCycle;
  settings: Settings;
  viewer: Viewer;
}
interface Filters {
  cycleId: string;
  view: 'mine' | 'team' | 'second_review' | 'all';
  status?: string;
  band?: string;
  departmentId?: string;
  managerId?: string;
}

const newId = () => new Types.ObjectId().toString();
/** Statuses in which the manager's review has not been submitted. */
const OPEN = ['self_assessment', 'manager_review'];

@Injectable()
export class AppraisalService implements OnModuleInit {
  constructor(
    private readonly appraisals: AppraisalRepository,
    private readonly appeals: AppealRepository,
    private readonly goals: GoalRepository,
    private readonly cycleRepository: CycleRepository,
    private readonly cycles: CycleService,
    private readonly sessions: SessionRepository,
    private readonly discussions: DiscussionRepository,
    private readonly moves: BandMoveRepository,
    private readonly people: PeopleService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly exports: ExportService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('appraisal-holds', (now) => this.holdWithoutGoals(now));
  }

  // ---- Reading ----

  /** Opens an appraisal for someone who has a part in it. */
  async load(actor: Actor, id: string): Promise<Loaded> {
    const appraisal =
      (await this.appraisals.findById(actor.organizationId, id)) ??
      notFound('Appraisal not found');
    const [cycle, session] = await Promise.all([
      this.cycles.require(actor.organizationId, appraisal.cycleId),
      appraisal.sessionId
        ? this.sessions.findById(actor.organizationId, appraisal.sessionId)
        : null,
    ]);
    const settings = await this.cycles.settingsOf(cycle);
    const viewer =
      viewerOf(actor, appraisal, this.panelIds(session, settings)) ??
      // Whoever decides an appeal reads the appraisal as a panel member does.
      ((await this.appeals.count(actor.organizationId, {
        appraisalId: id,
        reviewerId: actor.id,
      }))
        ? 'panel'
        : null);
    return viewer
      ? { appraisal, cycle, settings, viewer }
      : forbidden('You cannot see this appraisal');
  }

  async retrieve(actor: Actor, id: string) {
    const { appraisal, cycle, settings, viewer } = await this.load(actor, id);
    const [goals, appeal] = await Promise.all([
      this.goals.find(actor.organizationId, {
        cycleId: appraisal.cycleId,
        'owner.id': appraisal.person.id,
        status: { $ne: 'inactive' },
      }),
      this.appeals.findOne(actor.organizationId, { appraisalId: id }),
    ]);
    return {
      ...present(appraisal, cycle, settings, viewer),
      goals,
      scales: {
        behaviours: settings.coreValues.values,
        leadership: settings.coreValues.leadership,
        ratings: settings.coreValues.scale,
      },
      due: {
        self: dueDate(cycle, appraisal, STAGE.SELF),
        manager: dueDate(cycle, appraisal, STAGE.MANAGER),
      },
      appeal: appeal && {
        id: String(appeal._id),
        status: appeal.status,
        outcome: appeal.outcome,
      },
    };
  }

  async list(actor: Actor, query: Filters & Paging) {
    const { rows, cycle, settings } = await this.select(actor, query);
    const found = rows.filter(({ item }) =>
      matches(
        query.search,
        item.person.name,
        item.person.department,
        item.managerName,
      ),
    );
    const page = paginate(found, query.page, query.limit);
    return {
      items: page.items.map(({ item, viewer, state }) => ({
        ...this.row(item, cycle, settings, viewer),
        state,
      })),
      meta: page.meta,
    };
  }

  async stageCounts(actor: Actor, query: Filters) {
    const { rows, cycle } = await this.select(actor, query);
    const count = (status: string) =>
      rows.filter(({ item }) => item.status === status).length;
    return {
      total: rows.length,
      currentStage: currentStage(cycle),
      counts: Object.fromEntries(
        [
          'self_assessment',
          'manager_review',
          'second_review',
          'calibration',
          'final_sign_off',
          'signed_off',
          'on_hold',
          'exempt',
        ].map((status) => [status, count(status)]),
      ),
    };
  }

  async listActivity(
    actor: Actor,
    query: ActivityQuery & { appraisalId: string },
  ) {
    const { viewer, cycle } = await this.load(actor, query.appraisalId);
    if (viewer === 'employee' && !employeesCanSee(cycle))
      return forbidden('Activity opens once results are out');
    return this.activity.list(
      viewer === 'employee' ? { ...actor, isAdmin: false } : actor,
      { entity: ActivityEntity.APPRAISAL, entityId: query.appraisalId },
      query,
    );
  }

  async export(actor: Actor, query: Filters & ExportRequest) {
    const { rows, cycle, settings } = await this.select(actor, query);
    await this.exports.allow(actor, settings, query, {
      entity: ActivityEntity.CYCLE,
      entityId: query.cycleId,
      cycleId: query.cycleId,
      what: 'Appraisals',
    });
    const columns = [
      'employee',
      'department',
      'manager',
      'status',
      'score',
      'band',
    ];
    if (query.includeRestricted)
      columns.push('recommendations', 'recommendation_note');
    return toCsv(
      `${cycle.name} appraisals`,
      rows.map(({ item, viewer }) => {
        const row = this.row(item, cycle, settings, viewer);
        return {
          employee: item.person.name,
          department: item.person.department,
          manager: item.managerName,
          status: item.status,
          score: row.score,
          band: row.band?.name,
          recommendations:
            viewer === 'admin'
              ? item.manager?.recommendations.join('; ')
              : null,
          recommendation_note:
            viewer === 'admin' ? item.manager?.recommendationNote : null,
        };
      }),
      columns,
    );
  }

  // ---- Self-assessment ----

  async saveSelf(actor: Actor, id: string, body: ReviewInput) {
    const loaded = await this.loadSelf(actor, id);
    const review = await this.compose(loaded, body, 'self');
    await this.write(loaded.appraisal, ['self_assessment'], { self: review });
    return { saved: true, savedAt: review.savedAt };
  }

  async submitSelf(actor: Actor, id: string, body: ReviewInput) {
    const loaded = await this.loadSelf(actor, id);
    const { cycle, settings, appraisal } = loaded;
    const review = await this.compose(loaded, body, 'self');
    this.assertComplete(review, settings, cycle, 'self');
    await this.assertEvidence(appraisal, review, settings);
    review.submittedAt = new Date();
    await this.write(appraisal, ['self_assessment'], {
      self: review,
      selfScores: scoreReview(review, settings, cycle.weights, 'self'),
      status: 'manager_review',
    });
    await this.log(actor, appraisal, {
      event: 'self_assessment_submitted',
      title: 'Self-assessment submitted',
    });
    if (settings.notifications.appraisalSubmitted) {
      await this.tell(actor, [appraisal.managerId], {
        title: `${appraisal.person.name} submitted a self-assessment`,
        message: `You can now review ${appraisal.person.name} for ${cycle.name}.`,
        entityId: id,
        design: (options) =>
          buildEmail(
            'AP-05',
            {
              employee: appraisal.person.name,
              sent_at: review.submittedAt,
              due_date: dueDate(cycle, appraisal, STAGE.MANAGER),
              reviews_left: null,
            },
            options,
          ),
      });
    }
    return { submitted: true };
  }

  // ---- Manager review ----

  async saveManager(actor: Actor, id: string, body: ReviewInput) {
    const loaded = await this.loadManager(actor, id);
    const review = await this.compose(loaded, body, 'manager');
    await this.write(loaded.appraisal, OPEN, { manager: review });
    return {
      saved: true,
      savedAt: review.savedAt,
      scores: scoreReview(
        review,
        loaded.settings,
        loaded.cycle.weights,
        'manager',
      ),
    };
  }

  async submitManager(actor: Actor, id: string, body: ReviewInput) {
    const loaded = await this.loadManager(actor, id);
    const { cycle, settings, appraisal } = loaded;
    const review = await this.compose(loaded, body, 'manager');
    this.assertComplete(review, settings, cycle, 'manager');
    await this.assertEvidence(appraisal, review, settings);
    review.submittedAt = new Date();
    const scores = scoreReview(review, settings, cycle.weights, 'manager');
    const band = bandFor(scores.overall, cycle.bands)?.key ?? null;
    const needsSecond = settings.workflow.secondReviewer !== 'none';
    await this.write(appraisal, OPEN, {
      manager: review,
      scores,
      band,
      secondReview: null,
      unlockRequest: null,
      ...(needsSecond
        ? { status: 'second_review' }
        : this.afterReviews(cycle, band)),
    });
    await this.log(actor, appraisal, {
      event: 'manager_review_submitted',
      title: 'Manager review submitted',
    });
    if (needsSecond && settings.notifications.appraisalSubmitted) {
      await this.tell(actor, [appraisal.secondReviewerId], {
        title: `Second review: ${appraisal.person.name}`,
        message: `${appraisal.managerName ?? 'The line manager'} finished their review of ${appraisal.person.name}. Please agree it or send it back.`,
        entityId: id,
        design: (options) =>
          buildEmail(
            'AP-07',
            {
              employee: appraisal.person.name,
              manager: appraisal.managerName,
              due_date: dueDate(cycle, appraisal, STAGE.MANAGER),
            },
            options,
          ),
      });
    }
    return { submitted: true, scores, band };
  }

  // ---- Second review ----

  async agree(
    actor: Actor,
    id: string,
    body: { comment: string | null; recommendations: string[] },
  ) {
    const { appraisal, cycle, settings } = await this.loadSecond(actor, id);
    if (body.recommendations.length)
      this.assertCanRecommend(settings, body.recommendations, 'hod');
    await this.write(appraisal, ['second_review'], {
      secondReview: {
        agreedAt: new Date(),
        comment: body.comment,
        recommendations: body.recommendations,
        sentBackAt: null,
        sentBackReason: null,
      },
      ...this.afterReviews(cycle, appraisal.band),
    });
    await this.log(actor, appraisal, {
      event: 'second_review_agreed',
      title: 'Second reviewer agreed',
    });
    return { agreed: true };
  }

  async sendBack(actor: Actor, id: string, reason: string) {
    const { appraisal, cycle } = await this.loadSecond(actor, id);
    await this.write(appraisal, ['second_review'], {
      status: 'manager_review',
      'manager.submittedAt': null,
      secondReview: {
        agreedAt: null,
        comment: null,
        recommendations: [],
        sentBackAt: new Date(),
        sentBackReason: reason,
      },
    });
    await this.log(actor, appraisal, {
      event: 'second_review_sent_back',
      title: 'Sent back to the manager',
      detail: reason,
    });
    await this.tell(actor, [appraisal.managerId], {
      title: `Your review of ${appraisal.person.name} was sent back`,
      message: `${actor.name} asked for changes: ${reason}`,
      entityId: id,
      // The reason can be about ratings, so it is read after logging in.
      design: (options) =>
        buildEmail(
          'AP-08',
          {
            second_reviewer: actor.name,
            employee: appraisal.person.name,
            due_date: dueDate(cycle, appraisal, STAGE.MANAGER),
          },
          options,
        ),
    });
    return { sentBack: true };
  }

  // ---- Evidence and comments ----

  async addEvidence(
    actor: Actor,
    id: string,
    body: {
      files: { name: string; url: string; size?: number | null }[];
      goalId: string | null;
    },
  ) {
    const { appraisal, cycle, settings, viewer } = await this.load(actor, id);
    if (!settings.general.appraisals.evidenceAllowed)
      return forbidden('Evidence is turned off in settings');
    if (
      !['employee', 'manager', 'admin'].includes(viewer) ||
      (viewer === 'admin' && !actor.isAdmin)
    ) {
      return forbidden('You cannot add evidence to this appraisal');
    }
    await this.cycles.requireOpen(actor.organizationId, String(cycle._id));
    if (appraisal.evidence.length + body.files.length > 50)
      return badRequest('An appraisal holds at most 50 files');
    const evidence = body.files.map((file) => ({
      id: newId(),
      name: file.name,
      url: file.url,
      size: file.size ?? null,
      goalId: body.goalId,
      addedById: actor.id,
      addedByName: actor.name,
      addedAt: new Date(),
    }));
    // Evidence stops once a panel may have read it.
    const saved = await this.appraisals.update(
      actor.organizationId,
      { _id: id, status: { $in: [...OPEN, 'second_review', 'on_hold'] } },
      { $push: { evidence: { $each: evidence } } },
    );
    if (!saved)
      return conflict('Evidence can no longer be added to this appraisal');
    await this.log(actor, appraisal, {
      event: 'evidence_added',
      title: 'Evidence added',
      detail: evidence.map((item) => item.name).join(', '),
    });
    return saved.evidence;
  }

  async removeEvidence(actor: Actor, id: string, evidenceId: string) {
    const { appraisal } = await this.load(actor, id);
    const item =
      appraisal.evidence.find((other) => other.id === evidenceId) ??
      notFound('File not found');
    if (item.addedById !== actor.id && !actor.isAdmin)
      return forbidden('Only the person who added a file can remove it');
    const saved = await this.appraisals.update(
      actor.organizationId,
      { _id: id, status: { $in: [...OPEN, 'on_hold'] } },
      { $pull: { evidence: { id: evidenceId } } },
    );
    if (!saved)
      return conflict('Evidence can no longer be removed from this appraisal');
    await this.log(actor, appraisal, {
      event: 'evidence_removed',
      title: 'Evidence removed',
      detail: item.name,
    });
    return saved.evidence;
  }

  async addComment(
    actor: Actor,
    id: string,
    body: { text: string; visibility: 'internal' | 'shared' },
  ) {
    const { appraisal, viewer } = await this.load(actor, id);
    if (viewer === 'employee')
      return forbidden(
        'Use your self-assessment or acknowledgement to comment',
      );
    if (actor.isViewer || viewer === 'head')
      return forbidden('You can read this appraisal but not comment on it');
    const comment = {
      id: newId(),
      ...body,
      byId: actor.id,
      byName: actor.name,
      at: new Date(),
    };
    await this.appraisals.update(
      actor.organizationId,
      { _id: id },
      { $push: { comments: comment } },
    );
    await this.log(actor, appraisal, {
      event: 'comment_added',
      title: 'Comment added',
      restricted: body.visibility === 'internal',
    });
    return comment;
  }

  // ---- Exceptions ----

  async requestUnlock(actor: Actor, id: string, reason: string) {
    const { appraisal, viewer } = await this.load(actor, id);
    if (viewer !== 'manager')
      return forbidden('Only the line manager can ask to unlock a review');
    await this.write(appraisal, ['second_review', 'calibration'], {
      unlockRequest: {
        byId: actor.id,
        byName: actor.name,
        reason,
        at: new Date(),
      },
    });
    await this.log(actor, appraisal, {
      event: 'unlock_requested',
      title: 'Unlock requested',
      detail: reason,
    });
    return { requested: true };
  }

  /** Reopens a submitted review. Its place in calibration and any move are lost. */
  async unlock(actor: Actor, id: string, reason: string) {
    const { appraisal, cycle } = await this.loadAsAdmin(actor, id);
    await this.leaveSession(appraisal);
    await this.write(appraisal, ['second_review', 'calibration'], {
      status: 'manager_review',
      'manager.submittedAt': null,
      scores: null,
      band: null,
      finalBand: null,
      finalReason: null,
      secondReview: null,
      sessionId: null,
      unlockRequest: null,
    });
    await this.log(actor, appraisal, {
      event: 'unlocked',
      title: 'Review unlocked',
      detail: reason,
    });
    await this.tell(actor, [appraisal.managerId], {
      title: `Review unlocked: ${appraisal.person.name}`,
      message: `You can change your review of ${appraisal.person.name} and submit it again.`,
      entityId: id,
      design: (options) =>
        buildEmail(
          'AP-19',
          {
            asked_by: actor.name,
            employee: appraisal.person.name,
            due_date: dueDate(cycle, appraisal, STAGE.MANAGER),
          },
          options,
        ),
    });
    return { unlocked: true };
  }

  async extend(
    actor: Actor,
    id: string,
    body: { stage: string; dueDate: Date; reason: string },
    now = new Date(),
  ) {
    const { appraisal, cycle } = await this.loadAsAdmin(actor, id);
    if (!stageOf(cycle, body.stage))
      return badRequest('This cycle does not have that stage');
    if (body.dueDate <= now)
      return badRequest('The new date must be in the future');
    const session = await this.sessionFor(appraisal);
    const limit =
      session?.scheduledFor ?? stageOf(cycle, STAGE.CALIBRATION)?.startDate;
    if (limit && body.dueDate >= limit)
      return badRequest(
        `The new date must be before calibration on ${limit.toDateString()}`,
      );
    await this.write(appraisal, [...OPEN, 'on_hold'], {
      [`dueDates.${body.stage}`]: body.dueDate,
    });
    await this.log(actor, appraisal, {
      event: 'due_date_extended',
      title: 'Due date extended',
      detail: `${body.stage.replace(/_/g, ' ')} to ${body.dueDate.toDateString()}. ${body.reason}`,
    });
    await this.tell(
      actor,
      [
        body.stage === STAGE.MANAGER
          ? appraisal.managerId
          : appraisal.person.id,
      ],
      {
        title: 'Your due date has moved',
        message: `The new date for ${appraisal.person.name} is ${body.dueDate.toDateString()}.`,
        entityId: id,
        design: (options) =>
          body.stage === STAGE.SELF
            ? buildEmail(
                'AP-04',
                {
                  new_date: body.dueDate,
                  hr_name: actor.name,
                  manager: null,
                },
                options,
              )
            : null,
      },
    );
    return { extended: true };
  }

  async exempt(
    actor: Actor,
    id: string,
    body: { reason: string; note: string | null },
  ) {
    const { appraisal } = await this.loadAsAdmin(actor, id);
    await this.leaveSession(appraisal);
    await this.write(
      appraisal,
      [...OPEN, 'second_review', 'calibration', 'on_hold'],
      {
        status: 'exempt',
        statusBefore:
          appraisal.status === 'on_hold'
            ? appraisal.statusBefore
            : appraisal.status,
        exemptReason: body.reason,
        sessionId: null,
        finalBand: null,
        finalReason: null,
      },
    );
    await this.log(actor, appraisal, {
      event: 'exempted',
      title: 'Exempted from this cycle',
      detail: [body.reason.replace(/_/g, ' '), body.note]
        .filter(Boolean)
        .join('. '),
    });
    return { exempt: true };
  }

  async undoExempt(actor: Actor, id: string) {
    const { appraisal, cycle } = await this.loadAsAdmin(actor, id);
    if (cycle.release)
      return conflict(
        'Results are already scheduled, so this can no longer be undone',
      );
    const agreed = await this.goals.count(actor.organizationId, {
      cycleId: appraisal.cycleId,
      'owner.id': appraisal.person.id,
      status: 'active',
    });
    const before = appraisal.statusBefore ?? 'self_assessment';
    const hold =
      !agreed &&
      OPEN.includes(before) &&
      hasOpened(cycle, stageOf(cycle, STAGE.SELF) ? STAGE.SELF : STAGE.MANAGER);
    await this.write(appraisal, ['exempt'], {
      status: hold ? 'on_hold' : before,
      statusBefore: hold ? before : null,
      exemptReason: null,
    });
    await this.log(actor, appraisal, {
      event: 'exemption_undone',
      title: 'Exemption undone',
    });
    return { exempt: false };
  }

  async reassignSecond(
    actor: Actor,
    id: string,
    body: { secondReviewerId: string; reason: string },
  ) {
    const { appraisal } = await this.loadAsAdmin(actor, id);
    const result = await this.cycles.assignReviewers(actor, appraisal.cycleId, [
      {
        employeeId: appraisal.person.id,
        secondReviewerId: body.secondReviewerId,
      },
    ]);
    if (!result.assigned)
      return conflict('The second review is already finished');
    await this.log(actor, appraisal, {
      event: 'second_reviewer_reassigned',
      title: 'Second reviewer changed',
      detail: body.reason,
    });
    return result;
  }

  // ---- After release ----

  async acknowledge(actor: Actor, id: string, comment: string | null) {
    const { appraisal, cycle, viewer } = await this.load(actor, id);
    if (viewer !== 'employee')
      return forbidden('Only the employee can acknowledge their result');
    if (!employeesCanSee(cycle)) return conflict('Your result is not out yet');
    const saved = await this.appraisals.update(
      actor.organizationId,
      { _id: id, status: 'signed_off', acknowledgement: null },
      { acknowledgement: { at: new Date(), comment } },
    );
    if (!saved) return conflict('This result is already acknowledged');
    await this.log(actor, appraisal, {
      event: 'acknowledged',
      title: 'Result acknowledged',
    });
    return saved.acknowledgement;
  }

  async planConversation(actor: Actor, id: string, plannedFor: Date) {
    const { appraisal } = await this.loadForConversation(actor, id);
    const conversation = {
      heldAt: null,
      notes: null,
      loggedById: null,
      ...appraisal.conversation,
      plannedFor,
    };
    await this.appraisals.update(
      actor.organizationId,
      { _id: id },
      { conversation },
    );
    await this.log(actor, appraisal, {
      event: 'conversation_planned',
      title: 'Conversation planned',
      detail: plannedFor.toDateString(),
    });
    return conversation;
  }

  async logConversation(
    actor: Actor,
    id: string,
    body: { heldAt: Date; notes: string | null },
  ) {
    const { appraisal } = await this.loadForConversation(actor, id);
    const conversation = {
      plannedFor: appraisal.conversation?.plannedFor ?? null,
      ...body,
      loggedById: actor.id,
    };
    await this.appraisals.update(
      actor.organizationId,
      { _id: id },
      { conversation },
    );
    await this.log(actor, appraisal, {
      event: 'conversation_held',
      title: 'Conversation held',
      detail: body.heldAt.toDateString(),
    });
    return conversation;
  }

  // ---- Job ----

  /** Puts people with no agreed goals on hold once their review should begin. */
  async holdWithoutGoals(now: Date): Promise<void> {
    for (const cycle of await this.cycleRepository.findAcrossOrganizations({
      status: 'active',
    })) {
      const first = stageOf(cycle, STAGE.SELF) ? STAGE.SELF : STAGE.MANAGER;
      if (!hasOpened(cycle, first, now)) continue;
      const cycleId = String(cycle._id);
      const goals = await this.goals.find(
        cycle.organizationId,
        { cycleId, level: 'employee', status: 'active' },
        { select: 'owner' },
      );
      const agreed = goals.map((goal) => goal.owner!.id);
      const without = await this.appraisals.find(cycle.organizationId, {
        cycleId,
        status: { $in: OPEN },
        'person.id': { $nin: agreed },
      });
      for (const item of without) {
        const goalsDue = dueDate(cycle, item, STAGE.GOALS);
        if (goalsDue && goalsDue > now) continue;
        const saved = await this.appraisals.update(
          cycle.organizationId,
          { _id: item._id, status: item.status },
          { status: 'on_hold', statusBefore: item.status },
        );
        if (saved)
          await this.log(cycle.organizationId, item, {
            event: 'put_on_hold',
            title: 'On hold: no agreed goals',
          });
      }
    }
  }

  // ---- Inside ----

  async log(
    actor: Actor | string,
    appraisal: StoredAppraisal,
    entry: Omit<ActivityInput, 'entity' | 'entityId'>,
  ) {
    await this.activity.record(actor, {
      entity: ActivityEntity.APPRAISAL,
      entityId: appraisal._id,
      cycleId: appraisal.cycleId,
      affectedId: appraisal.person.id,
      affectedName: appraisal.person.name,
      ...entry,
    });
  }

  async tell(actor: Actor | string, ids: (string | null)[], message: Message) {
    const directory = await this.people.directory(
      typeof actor === 'string' ? actor : actor.organizationId,
    );
    await this.notify.send(
      actor,
      ids.map((id) => directory.get(id)),
      message,
    );
  }

  private panelIds(
    session: Stored<CalibrationSession> | null,
    settings: Settings,
  ): string[] {
    if (!session) return [];
    const committee = ['with_committee', 'signed_off'].includes(session.status)
      ? settings.workflow.committeeIds
      : [];
    return [...session.panel.map((member) => member.id), ...committee];
  }

  private async select(actor: Actor, query: Filters) {
    const cycle = await this.cycles.require(
      actor.organizationId,
      query.cycleId,
    );
    const settings = await this.cycles.settingsOf(cycle);
    const where: Record<string, any> = { cycleId: query.cycleId };
    if (query.view === 'mine') where['person.id'] = actor.id;
    else if (query.view === 'team') where.managerId = actor.id;
    else if (query.view === 'second_review') where.secondReviewerId = actor.id;
    else if (!canReadAll(actor))
      where.$or = [
        { 'person.id': actor.id },
        { managerId: actor.id },
        { secondReviewerId: actor.id },
        ...departmentClause(actor),
      ];
    if (query.departmentId) where['person.departmentId'] = query.departmentId;
    if (query.managerId)
      where.managerId = query.view === 'team' ? actor.id : query.managerId;

    const [items, appeals] = await Promise.all([
      this.appraisals.find(actor.organizationId, where, {
        sort: { 'person.name': 1 },
      }),
      this.appeals.find(
        actor.organizationId,
        { cycleId: query.cycleId },
        { select: 'appraisalId status' },
      ),
    ]);
    const rows = items.flatMap((item) => {
      const viewer = viewerOf(actor, item);
      if (!viewer) return [];
      const appeal = appeals.find(
        (other) => other.appraisalId === String(item._id),
      );
      const released =
        viewer === 'employee' ? employeesCanSee(cycle) : managersCanSee(cycle);
      const state =
        !released || item.status !== 'signed_off'
          ? item.status
          : appeal
            ? appeal.status === 'decided'
              ? 'appeal_decided'
              : 'appeal_open'
            : item.acknowledgement
              ? 'acknowledged'
              : 'no_response';
      return [{ item, viewer, state, released }];
    });
    return {
      cycle,
      settings,
      rows: rows.filter(({ item, viewer, state, released }) => {
        if (
          query.status === 'released'
            ? !released
            : query.status &&
              query.status !== state &&
              query.status !== item.status
        )
          return false;
        if (!query.band) return true;
        const band =
          this.row(item, cycle, settings, viewer).band?.key ?? 'not_rated';
        return band === query.band;
      }),
    };
  }

  private row(
    item: StoredAppraisal,
    cycle: StoredCycle,
    settings: Settings,
    viewer: Viewer,
  ) {
    const view = present(item, cycle, settings, viewer);
    const result = view.result?.band ?? null;
    const band = result ?? ('band' in view ? view.band : null);
    const score =
      viewer === 'employee'
        ? (view.result as { score?: number | null } | null)?.score
        : 'scores' in view
          ? view.scores?.overall
          : null;
    return {
      id: view.id,
      person: view.person,
      managerId: view.managerId,
      managerName: view.managerName,
      secondReviewerId: view.secondReviewerId,
      secondReviewerName: view.secondReviewerName,
      status: view.status,
      viewer,
      band: band || null,
      score: score == null ? null : round(score),
      evidenceCount: item.evidence.length,
      acknowledgedAt: item.acknowledgement?.at ?? null,
      conversationHeldAt: item.conversation?.heldAt ?? null,
      due:
        item.status === 'self_assessment'
          ? dueDate(cycle, item, STAGE.SELF)
          : OPEN.includes(item.status)
            ? dueDate(cycle, item, STAGE.MANAGER)
            : null,
    };
  }

  private async compose(
    { appraisal, settings }: Loaded,
    body: ReviewInput,
    by: 'self' | 'manager',
  ): Promise<Review> {
    const goals = await this.goals.find(appraisal.organizationId, {
      cycleId: appraisal.cycleId,
      'owner.id': appraisal.person.id,
      status: 'active',
    });
    const unknown = body.goals.find(
      (item) => !goals.some((goal) => String(goal._id) === item.goalId),
    );
    if (unknown)
      return badRequest(
        'One of the goals is not an agreed goal of this person',
      );
    const steps = settings.coreValues.scale.map((step) => step.value);
    const ratings = [...body.behaviours, ...(body.leadership ?? [])].map(
      (item) => item.rating,
    );
    if (ratings.some((rating) => rating !== null && !steps.includes(rating)))
      return badRequest(`Ratings are ${steps.join(', ')}`);
    if (body.recommendations?.length)
      this.assertCanRecommend(settings, body.recommendations, 'manager');
    return buildReview(body, goals, settings, by);
  }

  private assertCanRecommend(
    settings: Settings,
    chosen: string[],
    who: 'manager' | 'hod',
  ): void {
    const { whoCanRecommend, available } = settings.general.recommendations;
    if (whoCanRecommend === (who === 'manager' ? 'hod_only' : 'manager_only'))
      forbidden('You cannot make recommendations in this cycle');
    if (chosen.some((item) => !available.includes(item)))
      badRequest('One of the recommendations is turned off in settings');
  }

  private assertComplete(
    review: Review,
    settings: Settings,
    cycle: StoredCycle,
    by: 'self' | 'manager',
  ): void {
    const gaps = reviewGaps(review, settings, cycle.weights, by);
    if (gaps.length) badRequest(gaps.join('. '));
  }

  private async assertEvidence(
    appraisal: StoredAppraisal,
    review: Review,
    settings: Settings,
  ): Promise<void> {
    const goals = await this.goals.find(appraisal.organizationId, {
      _id: { $in: review.goals.map((item) => item.goalId) },
    });
    const titles = missingEvidence(review, goals, appraisal.evidence, settings);
    if (titles.length)
      badRequest(`Attach evidence to these goals: ${titles.join(', ')}`);
  }

  /** Where an appraisal goes when both reviews are done. */
  private afterReviews(
    cycle: StoredCycle,
    band: string | null,
  ): Record<string, unknown> {
    return stageOf(cycle, STAGE.CALIBRATION)
      ? { status: 'calibration' }
      : { status: 'signed_off', finalBand: band };
  }

  private async loadSelf(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    if (loaded.viewer !== 'employee')
      return forbidden('Only the employee can write their self-assessment');
    await this.cycles.requireOpen(
      actor.organizationId,
      loaded.appraisal.cycleId,
    );
    if (!hasOpened(loaded.cycle, STAGE.SELF))
      return conflict('Self-assessment has not opened yet');
    this.assertStatus(loaded.appraisal, ['self_assessment']);
    return loaded;
  }

  private async loadManager(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    const { appraisal, cycle, settings } = loaded;
    if (appraisal.managerId !== actor.id || loaded.viewer === 'employee')
      return forbidden('Only the line manager can write this review');
    await this.cycles.requireOpen(actor.organizationId, appraisal.cycleId);
    if (!hasOpened(cycle, STAGE.MANAGER))
      return conflict('Manager review has not opened yet');
    this.assertStatus(appraisal, OPEN);
    if (
      appraisal.status === 'self_assessment' &&
      settings.workflow.selfAssessment === 'required'
    ) {
      const due = dueDate(cycle, appraisal, STAGE.SELF);
      if (due && due > new Date())
        return conflict(
          'Wait for the self-assessment, or until its due date passes',
        );
    }
    return loaded;
  }

  private async loadSecond(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    if (
      loaded.appraisal.secondReviewerId !== actor.id ||
      loaded.viewer === 'employee'
    ) {
      return forbidden('Only the second reviewer can do this');
    }
    await this.cycles.requireOpen(
      actor.organizationId,
      loaded.appraisal.cycleId,
    );
    this.assertStatus(loaded.appraisal, ['second_review']);
    return loaded;
  }

  private async loadAsAdmin(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    if (loaded.viewer === 'employee')
      return forbidden('You cannot make exceptions to your own appraisal');
    await this.cycles.requireOpen(
      actor.organizationId,
      loaded.appraisal.cycleId,
    );
    return loaded;
  }

  private async loadForConversation(actor: Actor, id: string): Promise<Loaded> {
    const loaded = await this.load(actor, id);
    if (loaded.appraisal.managerId !== actor.id || loaded.viewer === 'employee')
      return forbidden('Only the line manager can do this');
    if (!managersCanSee(loaded.cycle))
      return conflict('Conversations start once results reach managers');
    return loaded;
  }

  private assertStatus(appraisal: StoredAppraisal, allowed: string[]): void {
    if (allowed.includes(appraisal.status)) return;
    if (appraisal.status === 'on_hold')
      conflict('This appraisal is on hold until goals are agreed');
    if (appraisal.status === 'exempt')
      conflict('This person is exempt from the cycle');
    conflict('This step has already been completed');
  }

  private async write(
    appraisal: StoredAppraisal,
    from: string[],
    change: Record<string, unknown>,
  ): Promise<StoredAppraisal> {
    this.assertStatus(appraisal, from);
    const saved = await this.appraisals.update(
      appraisal.organizationId,
      {
        _id: appraisal._id,
        status: appraisal.status,
        updatedAt: appraisal.updatedAt,
      },
      change,
    );
    return (
      saved ??
      conflict('This appraisal has just been changed. Reload it and try again.')
    );
  }

  private async sessionFor(appraisal: StoredAppraisal) {
    if (appraisal.sessionId)
      return this.sessions.findById(
        appraisal.organizationId,
        appraisal.sessionId,
      );
    return this.sessions.findOne(appraisal.organizationId, {
      cycleId: appraisal.cycleId,
      departmentIds: appraisal.person.departmentId,
    });
  }

  private async leaveSession(appraisal: StoredAppraisal): Promise<void> {
    if (!appraisal.sessionId) return;
    const session = await this.sessions.findById(
      appraisal.organizationId,
      appraisal.sessionId,
    );
    if (
      session &&
      ['finalised', 'with_committee', 'signed_off'].includes(session.status)
    ) {
      return conflict(
        'Reopen the calibration session before changing this appraisal',
      );
    }
    const where = {
      sessionId: appraisal.sessionId,
      appraisalId: String(appraisal._id),
    };
    await this.discussions.remove(appraisal.organizationId, where);
    await this.moves.updateMany(
      appraisal.organizationId,
      { ...where, status: { $in: ['proposed', 'confirmed'] } },
      { $set: { status: 'withdrawn', decidedAt: new Date() } },
    );
  }
}
