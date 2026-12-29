import { DEFAULT_SETTINGS } from './settings.defaults';
import { checkSection } from './settings.service';
import { perspectivesFor } from './weights.rules';

const weights = {
  financial: 10,
  customer: 20,
  internal_process: 30,
  learning_and_growth: 40,
};
const set = {
  departmentId: null,
  jobFamily: null,
  jobTitleCodes: [] as string[],
  weights,
};
const bsc = (over: object) => ({ ...DEFAULT_SETTINGS.bsc, ...over });
const first = (settings: any, who: object) =>
  perspectivesFor(settings, who)[0]!.weight;

it('uses the weights of a department only when they vary by department', () => {
  const weightSets = [{ ...set, departmentId: 'a' }];
  const varies = bsc({ weightsVaryBy: 'department', weightSets });
  expect(first(varies, { departmentId: 'a' })).toBe(10);
  expect(first(varies, { departmentId: 'b' })).toBe(35);
  expect(first(varies, { departmentId: null })).toBe(35);
  expect(first(bsc({ weightSets }), { departmentId: 'a' })).toBe(35);
});

it('uses the weights of a job family by job title', () => {
  const settings = bsc({
    weightsVaryBy: 'job_family',
    weightSets: [{ ...set, jobFamily: 'Tech', jobTitleCodes: ['SE'] }],
  });
  expect(first(settings, { jobTitleCode: 'SE' })).toBe(10);
  expect(first(settings, { jobTitleCode: 'AC' })).toBe(35);
  expect(first(settings, { jobTitleCode: null })).toBe(35);
});

it('refuses settings that contradict each other', () => {
  expect(
    checkSection('bsc', bsc({ weightsSetBy: 'head_of_department' })),
  ).toMatch(/vary by department/);
  expect(
    checkSection(
      'bsc',
      bsc({
        weightSets: [{ ...set, departmentId: 'a' }],
        perspectives: [{ key: 'all', name: 'All', weight: 100 }],
      }),
    ),
  ).toMatch(/old perspectives/);
  expect(checkSection('bsc', DEFAULT_SETTINGS.bsc)).toBeNull();
});
