import { employeesCanSee, managersCanSee } from '../cycles/cycle.rules';
import type { Cycle } from '../cycles/cycle.schema';
import { goalProgress } from '../goals/goal.rules';
import type { Goal } from '../goals/goal.schema';
import type { Settings } from '../settings/settings.defaults';
import { Actor, canReadAll, canReadPerson } from '../shared/access/actor';
import type { Stored } from '../shared/repository/org.repository';
import { round } from '../shared/util/format';
import { overallScore, ScoreWeights, weighted } from '../shared/util/scoring';
import type {
  Appraisal,
  BehaviourScore,
  GoalScore,
  Review,
  Scores,
} from './appraisal.schema';

export interface ReviewInput {
  goals: { goalId: string; actual?: number | null; comment?: string | null }[];
  behaviours: BehaviourScore[];
  leadership?: BehaviourScore[];
  summary: string | null;
  recommendations?: string[];
  recommendationNote?: string | null;
}

const rated = (
  input: BehaviourScore[],
  known: { key: string }[],
): BehaviourScore[] =>
  known.map(({ key }) => {
    const item = input.find((other) => other.key === key);
    return {
      key,
      rating: item?.rating ?? null,
      comment: item?.comment ?? null,
    };
  });

/** Puts what someone typed against their goals and the scales of the cycle. */
export function buildReview(
  input: ReviewInput,
  goals: Stored<Goal>[],
  settings: Settings,
  by: 'self' | 'manager',
  now = new Date(),
): Review {
  const scored: GoalScore[] = goals.map((goal) => {
    const entry = input.goals.find((item) => item.goalId === String(goal._id));
    const actual =
      goal.framework === 'okr' ? null : (entry?.actual ?? goal.actual);
    return {
      goalId: String(goal._id),
      title: goal.title,
      perspective: goal.perspective,
      weight:
        goal.framework === 'okr' && !settings.okr.weightedObjectives
          ? 1
          : goal.weight,
      actual,
      score: goalProgress({ ...goal, actual }, settings),
      comment: entry?.comment ?? null,
    };
  });
  return {
    goals: scored,
    behaviours: rated(input.behaviours, settings.coreValues.values),
    leadership:
      by === 'manager'
        ? rated(input.leadership ?? [], settings.coreValues.leadership)
        : [],
    summary: input.summary,
    recommendations: by === 'manager' ? (input.recommendations ?? []) : [],
    recommendationNote:
      by === 'manager' ? (input.recommendationNote ?? null) : null,
    savedAt: now,
    submittedAt: null,
  };
}

export const ratesBehaviours = (
  settings: Settings,
  by: 'self' | 'manager',
): boolean =>
  settings.coreValues.raters.includes(
    by === 'self' ? 'employee' : 'line_manager',
  );

/** What is still missing before a review can be submitted. */
export function reviewGaps(
  review: Review,
  settings: Settings,
  weights: ScoreWeights,
  by: 'self' | 'manager',
): string[] {
  const gaps: string[] = [];
  const needsComment = settings.general.appraisals.commentRequired;
  const uncommented = (items: { comment: string | null }[]) =>
    needsComment && items.some((item) => !item.comment);

  if (!review.goals.length) gaps.push('There are no agreed goals to review');
  if (review.goals.some((goal) => goal.score === null))
    gaps.push('Every goal needs a result');
  if (uncommented(review.goals)) gaps.push('Every goal needs a comment');
  if (ratesBehaviours(settings, by)) {
    if (review.behaviours.some((item) => item.rating === null))
      gaps.push('Every core value needs a rating');
    if (uncommented(review.behaviours))
      gaps.push('Every core value needs a comment');
  }
  if (by === 'manager' && weights.leadership > 0) {
    if (review.leadership.some((item) => item.rating === null))
      gaps.push('Every leadership behaviour needs a rating');
    if (uncommented(review.leadership))
      gaps.push('Every leadership behaviour needs a comment');
  }
  if (!review.summary) gaps.push('Write a summary');
  return gaps;
}

/** Goals whose data source needs a file attached, and that have none. */
export function missingEvidence(
  review: Pick<Review, 'goals'>,
  goals: Pick<Stored<Goal>, '_id' | 'title' | 'source'>[],
  evidence: Pick<Appraisal['evidence'][number], 'goalId'>[],
  settings: Settings,
): string[] {
  if (!settings.general.appraisals.evidenceAllowed) return [];
  const strict = settings.bsc.sources
    .filter((source) => source.needsEvidence)
    .map((source) => source.name);
  return goals
    .filter((goal) => {
      const id = String(goal._id);
      return (
        goal.source !== null &&
        strict.includes(goal.source) &&
        review.goals.some((item) => item.goalId === id) &&
        !evidence.some((file) => file.goalId === id)
      );
    })
    .map((goal) => goal.title);
}

export function scoreReview(
  review: Review,
  settings: Settings,
  weights: ScoreWeights,
  by: 'self' | 'manager',
): Scores {
  const percentOf = (rating: number | null) =>
    settings.coreValues.scale.find((step) => step.value === rating)?.percent ??
    null;
  const behaviours = (
    items: BehaviourScore[],
    known: { key: string; weight: number }[],
  ) =>
    weighted(
      items.map((item) => ({
        score: percentOf(item.rating),
        weight: known.find((other) => other.key === item.key)?.weight ?? 0,
      })),
    );

  const parts = {
    goals: weighted(
      review.goals.map((goal) => ({ score: goal.score, weight: goal.weight })),
    ),
    competencies: ratesBehaviours(settings, by)
      ? behaviours(review.behaviours, settings.coreValues.values)
      : null,
    leadership:
      by === 'manager'
        ? behaviours(review.leadership, settings.coreValues.leadership)
        : null,
  };
  return {
    ...parts,
    overall: overallScore(parts, {
      goals: weights.goals,
      competencies: ratesBehaviours(settings, by) ? weights.competencies : 0,
      leadership: by === 'manager' ? weights.leadership : 0,
    }),
  };
}

export type Viewer =
  | 'employee'
  | 'manager'
  | 'second_reviewer'
  | 'panel'
  | 'admin'
  /** The HOD of the person's department: reads, never acts. */
  | 'head';

/**
 * How someone stands towards an appraisal; null when they may not open it.
 * An admin looking at their own appraisal sees what any employee would.
 */
export function viewerOf(
  actor: Actor,
  appraisal: Appraisal,
  panelIds: string[] = [],
): Viewer | null {
  if (appraisal.person.id === actor.id) return 'employee';
  if (canReadAll(actor)) return 'admin';
  if (appraisal.managerId === actor.id) return 'manager';
  if (appraisal.secondReviewerId === actor.id) return 'second_reviewer';
  if (panelIds.includes(actor.id)) return 'panel';
  return canReadPerson(actor, appraisal.person.id) ? 'head' : null;
}

const rounded = (scores: Scores | null): Scores | null =>
  scores && {
    goals: scores.goals === null ? null : round(scores.goals),
    competencies:
      scores.competencies === null ? null : round(scores.competencies),
    leadership: scores.leadership === null ? null : round(scores.leadership),
    overall: scores.overall === null ? null : round(scores.overall),
  };

/** The appraisal as one viewer may see it at this moment. */
export function present(
  appraisal: Stored<Appraisal>,
  cycle: Stored<Cycle>,
  settings: Settings,
  viewer: Viewer,
  now = new Date(),
) {
  const bandName = (key: string | null) =>
    cycle.bands.find((band) => band.key === key)?.name ?? null;
  const out =
    viewer === 'employee'
      ? employeesCanSee(cycle, now)
      : viewer === 'manager' || viewer === 'head'
        ? managersCanSee(cycle, now)
        : true;
  const final = appraisal.finalBand;
  const seesResult =
    out && (viewer !== 'second_reviewer' || managersCanSee(cycle, now));
  const { visibility, general } = settings;

  const base = {
    id: String(appraisal._id),
    cycle: {
      id: String(cycle._id),
      name: cycle.name,
      framework: cycle.framework,
      periodStart: cycle.periodStart,
      periodEnd: cycle.periodEnd,
    },
    person: appraisal.person,
    managerId: appraisal.managerId,
    managerName: appraisal.managerName,
    secondReviewerId: appraisal.secondReviewerId,
    secondReviewerName: appraisal.secondReviewerName,
    status: appraisal.status,
    exemptReason: appraisal.exemptReason,
    dueDates: appraisal.dueDates,
    viewer,
    resultsOut: out && Boolean(cycle.release),
    evidence: appraisal.evidence,
    acknowledgement: appraisal.acknowledgement,
    conversation: appraisal.conversation && {
      plannedFor: appraisal.conversation.plannedFor,
      heldAt: appraisal.conversation.heldAt,
      notes: appraisal.conversation.notes,
    },
    respondBy: seesResult ? (cycle.release?.respondBy ?? null) : null,
  };

  if (viewer === 'employee') {
    const sees = settings.ratings.employeeSees;
    const manager = out && appraisal.manager;
    return {
      ...base,
      self: appraisal.self,
      selfScores: rounded(appraisal.selfScores),
      review: manager
        ? {
            goals: sees.scoreBreakdown
              ? manager.goals
              : manager.goals.map(({ goalId, title, comment }) => ({
                  goalId,
                  title,
                  comment,
                })),
            behaviours: sees.scoreBreakdown
              ? manager.behaviours
              : manager.behaviours.map(({ key, comment }) => ({
                  key,
                  comment,
                })),
            summary: manager.summary,
          }
        : null,
      result:
        out && final
          ? {
              band: sees.bandName
                ? { key: final, name: bandName(final) }
                : null,
              score:
                sees.numericScore && appraisal.scores?.overall != null
                  ? round(appraisal.scores.overall)
                  : null,
              breakdown: sees.scoreBreakdown ? rounded(appraisal.scores) : null,
              reason:
                visibility.employeeSees === 'final_rating_and_reason'
                  ? appraisal.finalReason
                  : null,
            }
          : null,
      comments: out
        ? appraisal.comments.filter(
            (comment) => comment.visibility === 'shared',
          )
        : [],
    };
  }

  const selfVisible =
    Boolean(appraisal.self?.submittedAt) &&
    general.appraisals.reviewersSeeSelfAssessment;
  const manager =
    viewer === 'manager' || appraisal.manager?.submittedAt
      ? appraisal.manager
      : null;
  const recommendationsVisible =
    viewer === 'admin' ||
    (viewer !== 'panel' &&
      general.recommendations.visibleTo === 'hr_and_reviewers');
  const bandsOnly =
    (viewer === 'manager' || viewer === 'head') &&
    visibility.managerSees === 'bands_only';
  return {
    ...base,
    self: selfVisible ? appraisal.self : null,
    selfScores:
      selfVisible && !bandsOnly ? rounded(appraisal.selfScores) : null,
    review:
      manager && (recommendationsVisible || viewer === 'manager')
        ? manager
        : manager && {
            ...manager,
            recommendations: undefined,
            recommendationNote: undefined,
          },
    secondReview:
      appraisal.secondReview &&
      (recommendationsVisible
        ? appraisal.secondReview
        : { ...appraisal.secondReview, recommendations: undefined }),
    scores: bandsOnly ? null : rounded(appraisal.scores),
    band: appraisal.band && {
      key: appraisal.band,
      name: bandName(appraisal.band),
    },
    previousBand: appraisal.previousBand && {
      key: appraisal.previousBand,
      name: bandName(appraisal.previousBand),
    },
    // Managers learn of a calibration change on the day results reach them.
    result:
      seesResult && final
        ? {
            band: { key: final, name: bandName(final) },
            reason: appraisal.finalReason,
          }
        : null,
    comments: appraisal.comments,
    unlockRequest:
      viewer === 'admin' || viewer === 'manager'
        ? appraisal.unlockRequest
        : null,
    sessionId:
      viewer === 'admin' || viewer === 'panel' ? appraisal.sessionId : null,
  };
}
