import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { KpiType } from '../shared/util/scoring';
import { blockers, goalProgress, sheetChecks, sheetStatus } from './goal.rules';
import type { Goal } from './goal.schema';
import { updateGoalBody } from './goal.validation';

const goal = (over: Partial<Goal>): Goal =>
  ({
    framework: 'bsc',
    weight: 100,
    kpiType: KpiType.HIGHER_IS_BETTER,
    target: 10,
    threshold: null,
    actual: null,
    keyResults: [],
    parentId: 'p',
    perspective: 'financial',
    ...over,
  }) as Goal;
const result = (start: number, target: number, current: number) => ({
  id: 'k',
  title: 'k',
  start,
  target,
  current,
  unit: null,
  confidence: null,
});

it('has no progress until something is measured', () => {
  expect(goalProgress(goal({}), DEFAULT_SETTINGS)).toBeNull();
  expect(goalProgress(goal({ actual: 0 }), DEFAULT_SETTINGS)).toBe(0);
});

it('averages key results', () => {
  expect(
    goalProgress(
      goal({
        framework: 'okr',
        keyResults: [result(0, 10, 5), result(10, 0, 10)],
      }),
      DEFAULT_SETTINGS,
    ),
  ).toBe(25);
});

it('blocks weights that do not total 100, but only warns about perspectives', () => {
  const blocked = (weights: number[]) =>
    blockers(
      sheetChecks(
        weights.map((weight) => goal({ weight })),
        'bsc',
        'employee',
        DEFAULT_SETTINGS,
      ),
    );
  expect(blocked([60, 40])).toEqual([]);
  expect(blocked([33.3, 33.3, 33.4])).toEqual([]);
  expect(blocked([60, 50])).toHaveLength(1);
});

it('needs a threshold for threshold KPIs', () => {
  expect(
    blockers(
      sheetChecks(
        [goal({ kpiType: KpiType.THRESHOLD })],
        'bsc',
        'employee',
        DEFAULT_SETTINGS,
      ),
    ),
  ).toHaveLength(1);
});

it('sums up a set of goals in one status', () => {
  expect(sheetStatus([])).toBe('not_started');
  expect(sheetStatus(['active', 'pending_approval'])).toBe('waiting');
  expect(sheetStatus(['active', 'inactive'])).toBe('agreed');
  expect(sheetStatus(['active', 'draft'])).toBe('drafting');
});

it('changes only what an update names, and clears a note when asked to', () => {
  expect(updateGoalBody.validate({ title: 'New' }).value).toEqual({
    title: 'New',
  });
  expect(updateGoalBody.validate({ measure: '' }).value).toEqual({
    measure: null,
  });
  expect(
    updateGoalBody.validate({ measure: 'x'.repeat(501) }).error,
  ).toBeDefined();
  expect(updateGoalBody.validate({}).error).toBeDefined();
  expect(
    updateGoalBody.validate({ keyResults: [{ title: 'a', target: 5 }] }).value
      .keyResults[0].start,
  ).toBe(0);
});
