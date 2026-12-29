import type { Settings } from '../settings/settings.defaults';
import type { WeightedPerspective } from '../settings/weights.rules';
import type { Framework } from '../cycles/cycle.schema';
import { average, round } from '../shared/util/format';
import { attainment, KpiType, scoreKpi } from '../shared/util/scoring';
import type { Goal, GoalLevel, GoalStatus } from './goal.schema';

type Measured = Pick<
  Goal,
  'framework' | 'keyResults' | 'kpiType' | 'target' | 'threshold'
> & { actual: number | null };

/** Percent of the target reached, or null before anything is measured. */
export function goalProgress(
  goal: Measured,
  settings: Pick<Settings, 'bsc' | 'okr'>,
): number | null {
  if (goal.framework === 'okr') {
    const results = goal.keyResults.map((item) =>
      attainment(item, item.current, settings.okr.capAttainment),
    );
    const mean = average(results);
    return mean === null ? null : round(mean * 100);
  }
  if (
    goal.actual === null ||
    goal.actual === undefined ||
    goal.kpiType === null ||
    goal.target === null
  )
    return null;
  return round(
    scoreKpi(
      { kpiType: goal.kpiType, target: goal.target, threshold: goal.threshold },
      goal.actual,
      settings.bsc.scoreCap,
    ),
  );
}

export interface Check {
  key: string;
  passed: boolean;
  /** A blocking check has to pass before goals are submitted or approved. */
  blocking: boolean;
  message: string;
}

const NEEDS_THRESHOLD: (KpiType | null)[] = [
  KpiType.THRESHOLD,
  KpiType.LOWER_THRESHOLD,
];

/** What is right and wrong with one person's (or team's) set of goals. */
export function sheetChecks(
  goals: Goal[],
  framework: Framework,
  level: GoalLevel,
  settings: Settings,
  perspectives: WeightedPerspective[] = settings.bsc.perspectives,
): Check[] {
  const checks: Check[] = [];
  const add = (
    key: string,
    passed: boolean,
    blocking: boolean,
    message: string,
  ) => checks.push({ key, passed, blocking, message });
  const unaligned = goals.filter((goal) => !goal.parentId).length;

  if (framework === 'okr') {
    const { okr } = settings;
    const undated = goals.filter(
      (goal) => !goal.startDate || !goal.endDate,
    ).length;
    add(
      'objective_count',
      goals.length >= okr.minObjectives && goals.length <= okr.maxObjectives,
      goals.length > okr.maxObjectives || goals.length === 0,
      `${goals.length} objectives. ${okr.minObjectives} to ${okr.maxObjectives} are expected.`,
    );
    add(
      'key_results',
      goals.every(
        (goal) =>
          goal.keyResults.length >= okr.minKeyResults &&
          goal.keyResults.length <= okr.maxKeyResults,
      ),
      true,
      `Each objective needs ${okr.minKeyResults} to ${okr.maxKeyResults} key results`,
    );
    if (level !== 'company') {
      add(
        'aligned',
        unaligned === 0,
        okr.parentRequired,
        `${unaligned} objectives are not aligned to one above`,
      );
    }
    add(
      'dates',
      undated === 0,
      okr.datesRequired,
      `${undated} objectives have no dates`,
    );
    if (!okr.weightedObjectives) return checks;
  }

  const total = round(
    goals.reduce((sum, goal) => sum + goal.weight, 0),
    2,
  );
  const canExceed = framework === 'bsc' && settings.bsc.weightCanExceed100;
  add(
    'weights',
    canExceed ? total >= 100 : total === 100,
    true,
    `Weights total ${total}%. They must total 100%.`,
  );
  if (framework === 'okr') return checks;

  const unmeasured = goals.filter(
    (goal) =>
      goal.target === null ||
      !goal.kpiType ||
      (NEEDS_THRESHOLD.includes(goal.kpiType) && goal.threshold === null),
  ).length;
  add(
    'measurable',
    unmeasured === 0,
    true,
    `${unmeasured} goals have no target to measure against`,
  );
  if (level !== 'company')
    add(
      'aligned',
      unaligned === 0,
      false,
      `${unaligned} goals are not aligned to one above`,
    );
  const missing = perspectives.filter(
    (item) => !goals.some((goal) => goal.perspective === item.key),
  );
  add(
    'perspectives',
    missing.length === 0,
    false,
    missing.length
      ? `Nothing under ${missing.map((item) => item.name).join(', ')}`
      : 'Every perspective is covered',
  );
  const off = perspectiveUse(goals, perspectives).filter(({ used, weight }) =>
    canExceed ? used < weight : used !== weight,
  );
  add(
    'perspective_weights',
    off.length === 0,
    false,
    off.length
      ? off
          .map((item) => `${item.name} has ${item.used}% of ${item.weight}%`)
          .join('. ')
      : 'Goals follow the weight of each perspective',
  );
  return checks;
}

/** How much of each perspective's weight a set of goals takes up. */
export const perspectiveUse = (
  goals: Pick<Goal, 'perspective' | 'weight'>[],
  perspectives: WeightedPerspective[],
) =>
  perspectives.map((item) => ({
    ...item,
    used: round(
      goals
        .filter((goal) => goal.perspective === item.key)
        .reduce((sum, goal) => sum + goal.weight, 0),
      2,
    ),
  }));

export const blockers = (checks: Check[]): string[] =>
  checks
    .filter((check) => check.blocking && !check.passed)
    .map((check) => check.message);

/** The one status shown for a set of goals. */
export function sheetStatus(statuses: GoalStatus[]): string {
  const live = statuses.filter((status) => status !== 'inactive');
  if (!live.length) return 'not_started';
  if (live.includes('pending_approval')) return 'waiting';
  if (live.includes('sent_back')) return 'sent_back';
  return live.every((status) => status === 'active') ? 'agreed' : 'drafting';
}
