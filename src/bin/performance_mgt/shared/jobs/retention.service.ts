import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AppealRepository,
  AppraisalRepository,
} from '../../appraisals/appraisal.repository';
import type { Appraisal, Review } from '../../appraisals/appraisal.schema';
import {
  BandMoveRepository,
  DiscussionRepository,
} from '../../calibration/session.repository';
import { CycleRepository } from '../../cycles/cycle.repository';
import type { Cycle } from '../../cycles/cycle.schema';
import {
  FeedbackCycleRepository,
  FeedbackResponseRepository,
} from '../../feedback/feedback.repository';
import {
  GoalCheckInRepository,
  GoalRepository,
} from '../../goals/goal.repository';
import { ImprovementPlanRepository } from '../../plans/plan.repository';
import { PerformanceSettingsRepository } from '../../settings/settings.repository';
import type { Settings } from '../../settings/settings.defaults';
import { PerformanceSettingsService } from '../../settings/settings.service';
import { ActivityEntity } from '../activity/activity.schema';
import { ActivityService } from '../activity/activity.service';
import { PeopleRepository } from '../people/people.repository';
import type { Stored } from '../repository/org.repository';
import { JobsService } from './jobs.service';

type Period = Settings['retention']['appraisals'];
const REMOVED = 'Removed';

export function retentionCutoff(now: Date, months: number): Date {
  const cutoff = new Date(now);
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0),
  ).getUTCDate();
  cutoff.setUTCDate(Math.min(day, lastDay));
  return cutoff;
}

const closedAt = (cycle: Stored<Cycle>): Date | null =>
  cycle.completedAt ??
  (['cancelled', 'archived'].includes(cycle.status) && cycle.publishedAt
    ? cycle.periodEnd
    : null);

/** The scores of a review without anything a person wrote. */
const scoresOnly = (review: Review | null): Review | null =>
  review && {
    ...review,
    goals: review.goals.map((goal) => ({
      ...goal,
      title: REMOVED,
      comment: null,
    })),
    behaviours: review.behaviours.map((item) => ({ ...item, comment: null })),
    leadership: review.leadership.map((item) => ({ ...item, comment: null })),
    summary: null,
    recommendations: [],
    recommendationNote: null,
  };

/**
 * Applies the retention periods in the performance settings. Irreversible, so
 * it needs DATA_RETENTION_JOB_ENABLED=true, as the off-boarding job does. An
 * organization that never saved its retention settings is left alone.
 */
@Injectable()
export class PerformanceRetentionService implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly jobs: JobsService,
    private readonly stored: PerformanceSettingsRepository,
    private readonly settings: PerformanceSettingsService,
    private readonly people: PeopleRepository,
    private readonly cycles: CycleRepository,
    private readonly appraisals: AppraisalRepository,
    private readonly appeals: AppealRepository,
    private readonly goals: GoalRepository,
    private readonly checkIns: GoalCheckInRepository,
    private readonly discussions: DiscussionRepository,
    private readonly moves: BandMoveRepository,
    private readonly feedbackCycles: FeedbackCycleRepository,
    private readonly responses: FeedbackResponseRepository,
    private readonly plans: ImprovementPlanRepository,
    private readonly activity: ActivityService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('DATA_RETENTION_JOB_ENABLED') === 'true') {
      this.jobs.register('performance-retention', (now) => this.run(now));
    }
  }

  async run(now: Date): Promise<void> {
    for (const {
      organizationId,
      sections,
    } of await this.stored.findAcrossOrganizations({})) {
      const { retention, improvementPlans } =
        await this.settings.get(organizationId);
      const removed: string[] = [];
      if (sections?.retention) {
        const lastDays = await this.people.lastDays(organizationId);
        const appraisals = await this.dueAppraisals(
          organizationId,
          retention.appraisals,
          lastDays,
          now,
        );
        if (appraisals.length) {
          await this.clearAppraisals(
            organizationId,
            appraisals,
            retention.appraisals.whenEnded === 'delete',
          );
          removed.push(`${appraisals.length} appraisals`);
        }
        const withEvidence = (
          await this.dueAppraisals(
            organizationId,
            retention.evidence,
            lastDays,
            now,
          )
        ).filter((item) => item.evidence.length);
        if (withEvidence.length) {
          await this.appraisals.updateMany(
            organizationId,
            { _id: { $in: withEvidence.map((item) => item._id) } },
            { $set: { evidence: [] } },
          );
          removed.push(`evidence of ${withEvidence.length} appraisals`);
        }
        const responses = await this.clearFeedback(
          organizationId,
          retention.feedback,
          now,
        );
        if (responses) removed.push(`${responses} 360 responses`);
      }
      if (sections?.improvementPlans) {
        const plans = await this.plans.remove(organizationId, {
          status: { $in: ['closed', 'cancelled'] },
          closedAt: {
            $lte: retentionCutoff(now, improvementPlans.keepRecordMonths),
          },
        });
        if (plans) removed.push(`${plans} improvement plans`);
      }
      if (removed.length) {
        await this.activity.record(organizationId, {
          entity: ActivityEntity.SETTINGS,
          entityId: 'retention',
          event: 'retention_applied',
          title: 'Retention period ended',
          detail: removed.join(', '),
        });
      }
    }
  }

  private async dueAppraisals(
    organizationId: string,
    period: Period,
    lastDays: Map<string, Date>,
    now: Date,
  ): Promise<Stored<Appraisal>[]> {
    const cutoff = retentionCutoff(now, period.years * 12);
    const cycles = await this.cycles.find(organizationId, {});
    const ended = cycles.filter((cycle) => {
      const at = closedAt(cycle);
      return at && (period.countFrom === 'last_day' || at <= cutoff);
    });
    const items = await this.appraisals.find(organizationId, {
      cycleId: { $in: ended.map((cycle) => String(cycle._id)) },
      'person.name': { $ne: REMOVED },
    });
    if (period.countFrom === 'cycle_close') return items;
    return items.filter(
      (item) => (lastDays.get(item.person.id) ?? now) <= cutoff,
    );
  }

  private async clearAppraisals(
    organizationId: string,
    items: Stored<Appraisal>[],
    remove: boolean,
  ): Promise<void> {
    for (const item of items) {
      const appraisalId = String(item._id);
      const goals = await this.goals.find(
        organizationId,
        { cycleId: item.cycleId, 'owner.id': item.person.id },
        { select: '_id' },
      );
      const goalIds = goals.map((goal) => String(goal._id));
      await this.checkIns.remove(organizationId, { goalId: { $in: goalIds } });
      await this.goals.remove(organizationId, { _id: { $in: goalIds } });
      await this.appeals.remove(organizationId, { appraisalId });
      await this.discussions.remove(organizationId, { appraisalId });
      await this.moves.remove(organizationId, { appraisalId });
      if (remove) {
        await this.appraisals.remove(organizationId, { _id: item._id });
        continue;
      }
      await this.appraisals.update(
        organizationId,
        { _id: item._id },
        {
          person: {
            ...item.person,
            id: `removed-${appraisalId}`,
            name: REMOVED,
            jobTitle: null,
          },
          managerId: null,
          managerName: null,
          secondReviewerId: null,
          secondReviewerName: null,
          self: scoresOnly(item.self),
          manager: scoresOnly(item.manager),
          secondReview: null,
          finalReason: null,
          comments: [],
          evidence: [],
          acknowledgement: item.acknowledgement && {
            ...item.acknowledgement,
            comment: null,
          },
          conversation: null,
          unlockRequest: null,
        },
      );
    }
  }

  private async clearFeedback(
    organizationId: string,
    period: Period,
    now: Date,
  ): Promise<number> {
    // A person's leaving date is not kept against a rater, so this always
    // counts from the day the cycle closed.
    const cycles = await this.feedbackCycles.find(
      organizationId,
      {
        closedAt: { $ne: null, $lte: retentionCutoff(now, period.years * 12) },
      },
      { select: '_id' },
    );
    const cycleId = { $in: cycles.map((cycle) => String(cycle._id)) };
    if (period.whenEnded === 'delete')
      return this.responses.remove(organizationId, { cycleId });
    return this.responses.updateMany(
      organizationId,
      { cycleId, 'answers.text': { $type: 'string' } },
      { $set: { 'answers.$[].text': null } },
    );
  }
}
