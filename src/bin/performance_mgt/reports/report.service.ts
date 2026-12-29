import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailService } from '../../../email/email.service';
import { performanceMessageTemplate } from '../../../email/template/performance-message.template';
import {
  AppealRepository,
  AppraisalRepository,
} from '../appraisals/appraisal.repository';
import type { Appraisal } from '../appraisals/appraisal.schema';
import {
  BandMoveRepository,
  SessionRepository,
} from '../calibration/session.repository';
import {
  distribution,
  groupedDistribution,
  MIN_GROUP,
} from '../calibration/calibration.rules';
import { dueDate } from '../cycles/cycle.rules';
import { Cycle, STAGE } from '../cycles/cycle.schema';
import { CycleRepository } from '../cycles/cycle.repository';
import { CycleService } from '../cycles/cycle.service';
import {
  FeedbackCycleRepository,
  FeedbackRaterRepository,
} from '../feedback/feedback.repository';
import { GoalRepository } from '../goals/goal.repository';
import { goalProgress } from '../goals/goal.rules';
import type { Goal } from '../goals/goal.schema';
import { ImprovementPlanRepository } from '../plans/plan.repository';
import type { Settings } from '../settings/settings.defaults';
import type { Actor } from '../shared/access/actor';
import { AccessService } from '../shared/access/access.service';
import { ExportService } from '../shared/access/export.service';
import { ActivityEntity } from '../shared/activity/activity.schema';
import { ActivityService } from '../shared/activity/activity.service';
import { JobsService } from '../shared/jobs/jobs.service';
import { PeopleRepository } from '../shared/people/people.repository';
import type { Stored } from '../shared/repository/org.repository';
import { badRequest, notFound } from '../shared/util/fail';
import {
  average,
  CsvFile,
  endOfDay,
  round,
  share,
  toCsv,
} from '../shared/util/format';
import { bandShift } from '../shared/util/scoring';
import { ReportScheduleRepository } from './report.repository';
import type { ReportName, ReportSchedule } from './report.schema';
import { nextRun } from './schedule.rules';

interface Data {
  cycle: Stored<Cycle>;
  settings: Settings;
  appraisals: Stored<Appraisal>[];
}
interface Built {
  summary: Record<string, unknown>;
  rows: Record<string, unknown>[];
}

const mean = (values: (number | null | undefined)[]): number | null => {
  const value = average(
    values.filter(
      (item): item is number => item !== null && item !== undefined,
    ),
  );
  return value === null ? null : round(value);
};
const bandOf = (item: Pick<Appraisal, 'finalBand' | 'band'>) =>
  item.finalBand ?? item.band;

function groupBy<T>(
  items: T[],
  key: (item: T) => string | null,
): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = key(item) ?? 'Not recorded';
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

@Injectable()
export class ReportService implements OnModuleInit {
  private readonly logger = new Logger(ReportService.name);

  constructor(
    private readonly cycles: CycleService,
    private readonly cycleRepository: CycleRepository,
    private readonly appraisals: AppraisalRepository,
    private readonly appeals: AppealRepository,
    private readonly goals: GoalRepository,
    private readonly sessions: SessionRepository,
    private readonly moves: BandMoveRepository,
    private readonly feedbackCycles: FeedbackCycleRepository,
    private readonly raters: FeedbackRaterRepository,
    private readonly plans: ImprovementPlanRepository,
    private readonly schedules: ReportScheduleRepository,
    private readonly people: PeopleRepository,
    private readonly access: AccessService,
    private readonly exports: ExportService,
    private readonly activity: ActivityService,
    private readonly emails: EmailService,
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register('report-schedules', (now) => this.sendDue(now));
  }

  async retrieve(actor: Actor, name: ReportName, cycleId: string) {
    const data = await this.load(actor.organizationId, cycleId);
    return {
      cycle: { id: cycleId, name: data.cycle.name, status: data.cycle.status },
      ...(await this.build(name, data)),
    };
  }

  /** Two cycles side by side. Bands are matched by key, so scales may differ. */
  async compare(actor: Actor, cycleId: string, otherId: string) {
    if (cycleId === otherId) return badRequest('Choose two different cycles');
    const [first, second] = await Promise.all([
      this.load(actor.organizationId, cycleId),
      this.load(actor.organizationId, otherId),
    ]);
    const describe = ({ cycle, settings, appraisals }: Data) => ({
      id: String(cycle._id),
      name: cycle.name,
      framework: cycle.framework,
      people: appraisals.length,
      averageScore: mean(appraisals.map((item) => item.scores?.overall)),
      bands: this.bands(appraisals, cycle, settings),
    });
    const before = new Map(
      second.appraisals.map((item) => [item.person.id, item]),
    );
    const both = first.appraisals.flatMap((item) => {
      const previous = before.get(item.person.id);
      const [now, then] = [bandOf(item), previous && bandOf(previous)];
      return now && then ? [bandShift(then, now, first.cycle.bands)] : [];
    });
    const sameScale = second.cycle.bands.every((band) =>
      first.cycle.bands.some((item) => item.key === band.key),
    );
    return {
      cycles: [describe(first), describe(second)],
      inBoth: both.length,
      movement: sameScale
        ? {
            up: both.filter((shift) => shift > 0).length,
            same: both.filter((shift) => shift === 0).length,
            down: both.filter((shift) => shift < 0).length,
          }
        : null,
    };
  }

  async export(
    actor: Actor,
    name: ReportName,
    cycleId: string,
  ): Promise<CsvFile> {
    const data = await this.load(actor.organizationId, cycleId);
    await this.exports.allow(
      actor,
      data.settings,
      { includeRestricted: false },
      {
        entity: ActivityEntity.REPORT,
        entityId: name,
        cycleId,
        what: `${name} report`,
      },
    );
    return this.csv(name, data);
  }

  // ---- Schedules ----

  async listSchedules(actor: Actor) {
    const items = await this.schedules.find(
      actor.organizationId,
      {},
      { sort: { createdAt: -1 } },
    );
    const admins = await this.people.admins(actor.organizationId);
    return items.map((item) => ({
      ...item,
      recipients: item.recipientIds.map((id) => {
        const admin = admins.find((other) => String(other._id) === id);
        return {
          id,
          name: admin
            ? [admin.firstName, admin.lastName].filter(Boolean).join(' ')
            : 'Former admin',
        };
      }),
    }));
  }

  async addSchedule(
    actor: Actor,
    body: Pick<
      ReportSchedule,
      | 'report'
      | 'cycleId'
      | 'frequency'
      | 'hour'
      | 'recipientIds'
      | 'stopOn'
      | 'stopWhenCycleCloses'
    >,
    now = new Date(),
  ) {
    await this.cycles.require(actor.organizationId, body.cycleId);
    if (body.stopOn && body.stopOn <= now)
      return badRequest('The stop date must be in the future');
    const readers = await this.readers(actor.organizationId, body.recipientIds);
    if (readers.length !== body.recipientIds.length)
      return badRequest(
        'Reports can only go to admins who can see performance management',
      );
    const schedule = await this.schedules.create(actor.organizationId, {
      ...body,
      nextRunAt: nextRun({ ...body, lastRunAt: null }, now),
      createdById: actor.id,
      createdByName: actor.name,
    });
    await this.activity.record(actor, {
      entity: ActivityEntity.REPORT,
      entityId: schedule._id,
      cycleId: body.cycleId,
      event: 'report_scheduled',
      title: 'Report scheduled',
      detail: `${body.report}, ${body.frequency.replace(/_/g, ' ')}`,
    });
    return schedule;
  }

  async removeSchedule(actor: Actor, id: string) {
    const removed = await this.schedules.remove(actor.organizationId, {
      _id: id,
    });
    return removed ? { removed: true } : notFound('Schedule not found');
  }

  async sendDue(now: Date): Promise<void> {
    for (const schedule of await this.schedules.findAcrossOrganizations({
      nextRunAt: { $lte: now },
    })) {
      const { organizationId } = schedule;
      const cycle = await this.cycleRepository.findById(
        organizationId,
        schedule.cycleId,
      );
      const ended =
        cycle && !['active', 'paused', 'draft'].includes(cycle.status);
      if (
        !cycle ||
        (schedule.stopOn && endOfDay(schedule.stopOn) < now) ||
        (schedule.stopWhenCycleCloses && ended)
      ) {
        await this.schedules.remove(organizationId, { _id: schedule._id });
        continue;
      }
      // Move the date on before sending: a failed email is better than a repeat.
      const claimed = await this.schedules.update(
        organizationId,
        { _id: schedule._id, nextRunAt: schedule.nextRunAt },
        {
          lastRunAt: now,
          nextRunAt: nextRun({ ...schedule, lastRunAt: now }, now),
        },
      );
      if (!claimed) continue;
      try {
        const readers = await this.readers(
          organizationId,
          schedule.recipientIds,
        );
        if (!readers.length) continue;
        const file = await this.csv(
          schedule.report,
          await this.load(organizationId, schedule.cycleId),
        );
        for (const reader of readers) {
          await this.emails.emailDispatcher({
            to: reader.email,
            from: this.config.get<string>('EMAIL_FROM') ?? '',
            subject: `${cycle.name}: ${schedule.report} report`,
            html: performanceMessageTemplate(
              reader.name,
              `${cycle.name}: ${schedule.report} report`,
              'The report is attached.',
            ),
            attachments: [
              {
                filename: file.fileName,
                content: file.content,
                contentType: file.contentType,
              },
            ],
          });
        }
      } catch (error) {
        this.logger.error(
          `Report schedule ${String(schedule._id)} failed`,
          error as Error,
        );
      }
    }
  }

  // ---- Reports ----

  private async csv(name: ReportName, data: Data): Promise<CsvFile> {
    const { rows } = await this.build(name, data);
    return toCsv(`${data.cycle.name} ${name}`, rows);
  }

  private build(name: ReportName, data: Data): Promise<Built> | Built {
    switch (name) {
      case 'calibration':
        return this.calibration(data);
      case 'participation':
        return this.participation(data);
      case 'distribution':
        return this.distribution(data);
      case 'perspectives':
        return this.perspectives(data);
      case 'objectives':
        return this.objectives(data);
      default:
        return this.overview(data);
    }
  }

  private async overview({
    cycle,
    settings,
    appraisals,
  }: Data): Promise<Built> {
    const cycleId = String(cycle._id);
    const [exempt, appeals, openPlans, closedPlans] = await Promise.all([
      this.appraisals.count(cycle.organizationId, {
        cycleId,
        status: 'exempt',
      }),
      this.appeals.find(
        cycle.organizationId,
        { cycleId },
        { select: 'status outcome' },
      ),
      this.plans.count(cycle.organizationId, { live: true }),
      this.plans.find(
        cycle.organizationId,
        {
          status: 'closed',
          closedAt: {
            $gte: cycle.periodStart,
            $lte: endOfDay(cycle.periodEnd),
          },
        },
        { select: 'outcome' },
      ),
    ]);
    const submitted = appraisals.filter((item) => item.manager?.submittedAt);
    const bands = this.bands(appraisals, cycle, settings);
    return {
      summary: {
        people: appraisals.length,
        exempt,
        reviewsSubmitted: submitted.length,
        reviewsPercent: share(submitted.length, appraisals.length),
        averageScore: mean(appraisals.map((item) => item.scores?.overall)),
        averageSelfScore: mean(
          appraisals.map((item) => item.selfScores?.overall),
        ),
        acknowledged: appraisals.filter((item) => item.acknowledgement).length,
        appeals: {
          total: appeals.length,
          decided: appeals.filter((item) => item.status === 'decided').length,
          changed: appeals.filter((item) => item.outcome === 'changed').length,
        },
        // Cancelled plans are left out on purpose.
        improvementPlans: {
          open: openPlans,
          met: closedPlans.filter((item) => item.outcome === 'met').length,
          notMet: closedPlans.filter((item) => item.outcome === 'not_met')
            .length,
        },
      },
      rows: bands.map((band) => ({
        band: band.name,
        people: band.people,
        percent: band.percent,
        guide_percent: band.guidePercent,
      })),
    };
  }

  private async calibration({
    cycle,
    settings,
    appraisals,
  }: Data): Promise<Built> {
    const cycleId = String(cycle._id);
    const sessions = await this.sessions.find(
      cycle.organizationId,
      { cycleId },
      { sort: { name: 1 } },
    );
    const moves = await this.moves.find(cycle.organizationId, {
      sessionId: { $in: sessions.map((item) => String(item._id)) },
      status: 'confirmed',
    });
    const rows = sessions.map((session) => {
      const members = appraisals.filter(
        (item) => item.sessionId === String(session._id),
      );
      const shifts = moves
        .filter((move) => move.sessionId === String(session._id))
        .map((move) => bandShift(move.from, move.to, cycle.bands));
      const shape = this.bands(members, cycle, settings);
      const large =
        members.length >= settings.calibration.smallestSessionToCompare;
      return {
        session: session.name,
        status: session.status,
        people: members.length,
        moved_up: shifts.filter((shift) => shift > 0).length,
        moved_down: shifts.filter((shift) => shift < 0).length,
        average_score: mean(members.map((item) => item.scores?.overall)),
        within_guide: large
          ? shape.every((band) => band.withinGuide)
            ? 'yes'
            : 'no'
          : 'too small to compare',
      };
    });
    return {
      summary: {
        sessions: sessions.length,
        signedOff: sessions.filter((item) => item.status === 'signed_off')
          .length,
        ratingsMoved: new Set(moves.map((move) => move.appraisalId)).size,
        movedPercent: share(
          new Set(moves.map((move) => move.appraisalId)).size,
          appraisals.length,
        ),
        before: distribution(
          appraisals.map((item) => item.band),
          cycle.bands,
          settings.calibration.tolerance,
          settings.calibration.smallestSessionToCompare,
        ),
        after: this.bands(appraisals, cycle, settings),
      },
      rows,
    };
  }

  private async participation({ cycle, appraisals }: Data): Promise<Built> {
    const feedback = await this.feedbackCycles.find(
      cycle.organizationId,
      { appraisalCycleId: String(cycle._id), status: { $ne: 'draft' } },
      { select: '_id' },
    );
    const raters = feedback.length
      ? await this.raters.find(
          cycle.organizationId,
          {
            cycleId: { $in: feedback.map((item) => String(item._id)) },
            status: { $ne: 'awaiting_approval' },
          },
          { select: 'status' },
        )
      : [];
    const onTime = (item: Stored<Appraisal>, by: 'self' | 'manager') => {
      const at = item[by]?.submittedAt;
      const due = dueDate(
        cycle,
        item,
        by === 'self' ? STAGE.SELF : STAGE.MANAGER,
      );
      return Boolean(at && due && at <= due);
    };
    const measure = (items: Stored<Appraisal>[]) => ({
      people: items.length,
      self_submitted: items.filter((item) => item.self?.submittedAt).length,
      self_on_time: items.filter((item) => onTime(item, 'self')).length,
      reviews_submitted: items.filter((item) => item.manager?.submittedAt)
        .length,
      reviews_on_time: items.filter((item) => onTime(item, 'manager')).length,
      acknowledged: items.filter((item) => item.acknowledgement).length,
      conversations_held: items.filter((item) => item.conversation?.heldAt)
        .length,
    });
    return {
      summary: {
        ...measure(appraisals),
        feedback360: raters.length
          ? {
              asked: raters.length,
              submitted: raters.filter((item) => item.status === 'submitted')
                .length,
              percent: share(
                raters.filter((item) => item.status === 'submitted').length,
                raters.length,
              ),
            }
          : null,
      },
      rows: groupBy(appraisals, (item) => item.person.department).map(
        ([department, items]) => ({ department, ...measure(items) }),
      ),
    };
  }

  private distribution({ cycle, settings, appraisals }: Data): Built {
    const by = (
      groupOf: (item: Appraisal) => string | null,
      minimum?: number,
    ) =>
      groupedDistribution(
        appraisals,
        groupOf,
        bandOf,
        cycle.bands,
        settings.calibration,
        minimum,
      );
    const departments = by((item) => item.person.department);
    return {
      summary: {
        bands: this.bands(appraisals, cycle, settings),
        departments,
        managers: by(
          (item) => item.managerName,
          settings.calibration.compareManagersFrom,
        ),
      },
      rows: departments.map((group) => ({
        department: group.group,
        people: group.people ?? `fewer than ${MIN_GROUP}`,
        ...Object.fromEntries(
          cycle.bands.map((band) => [
            band.name,
            group.bands?.find((item) => item.key === band.key)?.percent ?? null,
          ]),
        ),
      })),
    };
  }

  private async perspectives({ cycle, settings }: Data): Promise<Built> {
    if (cycle.framework !== 'bsc')
      return badRequest(
        'Perspectives are reported for balanced scorecard cycles only',
      );
    const goals = await this.activeGoals(cycle);
    const rows = settings.bsc.perspectives.map((perspective) => {
      const own = goals.filter((goal) => goal.perspective === perspective.key);
      const at = (level: string) =>
        mean(
          own
            .filter((goal) => goal.level === level)
            .map((goal) => goalProgress(goal, settings)),
        );
      return {
        perspective: perspective.name,
        weight: perspective.weight,
        goals: own.length,
        company: at('company'),
        department: at('department'),
        employee: at('employee'),
      };
    });
    return {
      summary: {
        goals: goals.length,
        averageProgress: mean(
          goals.map((goal) => goalProgress(goal, settings)),
        ),
      },
      rows,
    };
  }

  private async objectives({ cycle, settings }: Data): Promise<Built> {
    if (cycle.framework !== 'okr')
      return badRequest('Objectives are reported for OKR cycles only');
    const goals = await this.activeGoals(cycle);
    const confidence = (goal: Goal) => {
      const all = goal.keyResults.map((item) => item.confidence);
      return (
        (['off_track', 'at_risk', 'on_track'] as const).find((level) =>
          all.includes(level),
        ) ?? 'not_set'
      );
    };
    return {
      summary: {
        objectives: goals.length,
        averageProgress: mean(
          goals.map((goal) => goalProgress(goal, settings)),
        ),
        confidence: Object.fromEntries(
          ['on_track', 'at_risk', 'off_track', 'not_set'].map((level) => [
            level,
            goals.filter((goal) => confidence(goal) === level).length,
          ]),
        ),
      },
      rows: goals.map((goal) => ({
        objective: goal.title,
        level: goal.level,
        owner: goal.owner?.name ?? null,
        key_results: goal.keyResults.length,
        progress: goalProgress(goal, settings),
        confidence: confidence(goal),
        last_check_in: goal.lastCheckInAt,
      })),
    };
  }

  // ---- Inside ----

  private activeGoals(cycle: Stored<Cycle>) {
    return this.goals.find(cycle.organizationId, {
      cycleId: String(cycle._id),
      status: 'active',
    });
  }

  private bands(appraisals: Appraisal[], cycle: Cycle, settings: Settings) {
    return distribution(
      appraisals.map(bandOf),
      cycle.bands,
      settings.calibration.tolerance,
      settings.calibration.smallestSessionToCompare,
    );
  }

  private async load(organizationId: string, cycleId: string): Promise<Data> {
    const cycle = await this.cycles.require(organizationId, cycleId);
    const [settings, appraisals] = await Promise.all([
      this.cycles.settingsOf(cycle),
      this.appraisals.find(organizationId, {
        cycleId,
        status: { $ne: 'exempt' },
      }),
    ]);
    return { cycle, settings, appraisals };
  }

  /** The chosen admins who can still read performance reports today. */
  private async readers(
    organizationId: string,
    ids: string[],
  ): Promise<{ id: string; name: string; email: string }[]> {
    const admins = (await this.people.admins(organizationId)).filter((admin) =>
      ids.includes(String(admin._id)),
    );
    const readers: { id: string; name: string; email: string }[] = [];
    for (const admin of admins) {
      const id = String(admin._id);
      const actor = await this.access.resolve({
        userId: id,
        adminUserId: id,
        email: admin.email,
        organizationId,
      } as Parameters<AccessService['resolve']>[0]);
      if (actor && (actor.isAdmin || actor.isViewer))
        readers.push({ id, name: actor.name, email: admin.email });
    }
    return readers;
  }
}
