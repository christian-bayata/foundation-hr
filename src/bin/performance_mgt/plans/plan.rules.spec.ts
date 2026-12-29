import { trainingNeeds } from './development-plan.service';
import {
  addWorkingDays,
  isFairer,
  openingGaps,
  outcomeOf,
} from './improvement-plan.rules';
import { addPlanBody, closeBody } from './plan.validation';

const area = (over = {}): any => ({
  id: 'a',
  title: 'Speed',
  kind: 'figure',
  baseline: 10,
  target: 50,
  ...over,
});

it('counts working days over a weekend', () => {
  // Thursday plus five working days is the next Thursday.
  expect(
    addWorkingDays(new Date('2026-06-04T09:00:00Z'), 5).toISOString(),
  ).toContain('2026-06-11');
});

it('lets a target only get easier, in either direction', () => {
  expect(isFairer(area(), 40)).toBe(true);
  expect(isFairer(area(), 60)).toBe(false);
  expect(isFairer(area(), 5)).toBe(false);
  expect(isFairer(area({ baseline: 20, target: 5 }), 8)).toBe(true);
  expect(isFairer(area({ baseline: 20, target: 5 }), 3)).toBe(false);
});

it('opens only with areas, support and a manager who is someone else', () => {
  const plan: any = {
    areas: [area()],
    support: [{}],
    managerId: 'm',
    person: { id: 'p' },
  };
  expect(openingGaps(plan, true)).toEqual([]);
  expect(openingGaps({ ...plan, support: [] }, true)).toHaveLength(1);
  expect(openingGaps({ ...plan, support: [] }, false)).toEqual([]);
  expect(
    openingGaps({ ...plan, areas: [], managerId: 'p' }, true),
  ).toHaveLength(2);
});

it('is met only when every target was reached', () => {
  expect(outcomeOf([{ reached: true }, { reached: true }])).toBe('met');
  expect(outcomeOf([{ reached: true }, { reached: false }])).toBe('not_met');
  expect(outcomeOf([])).toBe('not_met');
});

it('starts from a person or a request, never both', () => {
  const id = 'a'.repeat(24);
  expect(addPlanBody.validate({ requestId: id }).error).toBeUndefined();
  expect(addPlanBody.validate({ employeeId: id }).error).toBeDefined();
  expect(
    addPlanBody.validate({ employeeId: id, reason: 'x' }).error,
  ).toBeUndefined();
  expect(
    addPlanBody.validate({ employeeId: id, requestId: id, reason: 'x' }).error,
  ).toBeDefined();
  expect(closeBody.validate({ areas: [], note: 'x' }).error).toBeDefined();
});

it('names a skill as a training need only when two people chose it', () => {
  const plan = (id: string, skill: string, over = {}): any => ({
    private: false,
    status: 'active',
    person: { id, department: 'Eng' },
    goals: [{ skill, status: 'not_started' }],
    ...over,
  });
  expect(
    trainingNeeds([plan('a', 'SQL'), plan('a', 'SQL'), plan('b', 'Python')]),
  ).toEqual([]);
  expect(trainingNeeds([plan('a', 'SQL'), plan('b', ' sql ')])).toEqual([
    { skill: 'SQL', people: 2, departments: 1 },
  ]);
  expect(
    trainingNeeds([plan('a', 'SQL'), plan('b', 'SQL', { private: true })]),
  ).toEqual([]);
});
