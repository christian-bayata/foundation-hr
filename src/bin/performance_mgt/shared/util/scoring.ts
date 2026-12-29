export enum KpiType {
  HIGHER_IS_BETTER = 'higher_is_better',
  LESS_IS_MORE = 'less_is_more',
  LESS_OR_NOTHING = 'less_or_nothing',
  ALL_OR_NOTHING = 'all_or_nothing',
  NEGATIVE = 'negative',
  THRESHOLD = 'threshold',
  LOWER_THRESHOLD = 'lower_threshold',
  RATING_SCALE = 'rating_scale',
}

export interface Band {
  key: string;
  name: string;
  minScore: number;
  /** The guided share of people in this band, in percent. */
  guidePercent: number;
}

export interface ScoreWeights {
  goals: number;
  competencies: number;
  leadership: number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * How far a result got, in percent of its target. `cap` limits how far above
 * target a KPI can score. A negative KPI can go below zero.
 */
export function scoreKpi(
  kpi: { kpiType: KpiType; target: number; threshold?: number | null },
  actual: number,
  cap = 100,
): number {
  const { kpiType, target, threshold } = kpi;
  const ratio =
    target > 0 ? (actual / target) * 100 : actual >= target ? 100 : 0;

  switch (kpiType) {
    case KpiType.LESS_IS_MORE:
      return actual <= target ? 100 : clamp((target / actual) * 100, 0, 100);
    case KpiType.LESS_OR_NOTHING:
      return actual <= target ? 100 : 0;
    case KpiType.ALL_OR_NOTHING:
      return actual >= target ? 100 : 0;
    case KpiType.NEGATIVE:
      return actual >= target ? 100 : clamp(ratio - 100, -100, 0);
    case KpiType.THRESHOLD:
      return actual < (threshold ?? target) ? 0 : clamp(ratio, 0, cap);
    case KpiType.LOWER_THRESHOLD:
      return actual > (threshold ?? target) ? 0 : clamp(ratio, 0, 100);
    case KpiType.RATING_SCALE:
      return clamp((actual / 5) * 100, 0, 100);
    default:
      return clamp(ratio, 0, cap);
  }
}

/** Progress from start to target, 0.0 to 1.0. Works for falling targets too. */
export function attainment(
  result: { start: number; target: number },
  now: number,
  capped = true,
): number {
  const span = result.target - result.start;
  const value =
    span === 0 ? Number(now >= result.target) : (now - result.start) / span;
  return capped ? clamp(value, 0, 1) : Math.max(0, value);
}

/** A weighted average, or null while any part is missing. */
export function weighted(
  parts: { score: number | null | undefined; weight: number }[],
): number | null {
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  if (
    !parts.length ||
    total <= 0 ||
    parts.some((part) => part.score === null || part.score === undefined)
  )
    return null;
  return (
    parts.reduce((sum, part) => sum + part.score! * part.weight, 0) / total
  );
}

export const overallScore = (
  scores: {
    goals: number | null;
    competencies: number | null;
    leadership: number | null;
  },
  weights: ScoreWeights,
): number | null => {
  const total = weighted(
    [
      { score: scores.goals, weight: weights.goals },
      { score: scores.competencies, weight: weights.competencies },
      { score: scores.leadership, weight: weights.leadership },
    ].filter((part) => part.weight > 0),
  );
  // Binary fractions can leave 84.99999 for 85, which would drop a band.
  return total === null ? null : Math.round(clamp(total, 0, 100) * 1e6) / 1e6;
};

const ordered = (bands: Band[]) =>
  [...bands].sort((a, b) => b.minScore - a.minScore);

/** Bands meet with no gap, so the unrounded score decides: 84.9 is below 85. */
export const bandFor = (
  score: number | null | undefined,
  bands: Band[],
): Band | null =>
  score === null || score === undefined
    ? null
    : (ordered(bands).find((band) => score >= band.minScore) ?? null);

/** Position from the top, 0 being the highest band. */
export const bandRank = (key: string, bands: Band[]): number =>
  ordered(bands).findIndex((band) => band.key === key);

/** How many bands up (positive) or down a change is. */
export const bandShift = (from: string, to: string, bands: Band[]): number =>
  bandRank(from, bands) - bandRank(to, bands);
