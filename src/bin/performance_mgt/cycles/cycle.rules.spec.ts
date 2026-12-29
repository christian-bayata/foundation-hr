import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import { Directory, Person } from '../shared/people/people.service';
import {
  currentStage,
  dueDate,
  planStages,
  resolveParticipants,
  secondReviewerFor,
  stageProblem,
} from './cycle.rules';

const day = (text: string) => new Date(`${text}T00:00:00Z`);
const stage = (key: string, start: string, end: string) => ({
  key,
  name: key,
  owner: 'employee',
  startDate: day(start),
  endDate: day(end),
});
const person = (id: string, over: Partial<Person> = {}): Person => ({
  id,
  name: id,
  email: `${id}@test.co`,
  isEmployee: true,
  employeeCode: null,
  jobTitle: null,
  jobTitleCode: null,
  departmentId: 'eng',
  departmentCode: 'ENG',
  department: 'Engineering',
  managerId: 'manager',
  managerName: 'manager',
  jobType: 'full_time',
  employeeType: 'employee',
  sex: null,
  employmentDate: day('2020-01-01'),
  avatarUrl: null,
  active: true,
  onProbation: false,
  onNotice: false,
  ...over,
});
const directory = (people: Person[], headId: string | null = 'head') =>
  new Directory(
    new Map(people.map((item) => [item.id, item])),
    [{ id: 'eng', code: 'ENG', name: 'Engineering', headId, headName: headId }],
    new Map(),
  );

describe('stageProblem', () => {
  const review = stage('manager_review', '2026-02-01', '2026-02-10');

  it('accepts stages that follow each other', () => {
    expect(
      stageProblem([stage('goal_setting', '2026-01-01', '2026-01-31'), review]),
    ).toBeNull();
    expect(
      stageProblem(
        planStages(DEFAULT_SETTINGS.workflow.stages, day('2026-01-01')),
      ),
    ).toBeNull();
  });

  it('refuses overlaps, wrong order, and missing or unusable stages', () => {
    expect(
      stageProblem([stage('goal_setting', '2026-01-01', '2026-02-01'), review]),
    ).toMatch(/overlaps/);
    expect(
      stageProblem([review, stage('goal_setting', '2026-03-01', '2026-03-02')]),
    ).toMatch(/out of order/);
    expect(
      stageProblem([stage('goal_setting', '2026-01-01', '2026-01-02')]),
    ).toMatch(/manager review/);
    expect(
      stageProblem([
        review,
        stage('final_sign_off', '2026-03-01', '2026-03-02'),
      ]),
    ).toMatch(/calibration/);
    expect(
      stageProblem([stage('manager_review', '2026-02-02', '2026-02-01')]),
    ).toMatch(/ends before/);
  });
});

it('uses a person’s own due date before the one of the stage', () => {
  const stages = [stage('manager_review', '2026-02-01', '2026-02-10')];
  expect(
    dueDate({ stages }, { dueDates: {} }, 'manager_review')?.toISOString(),
  ).toContain('2026-02-10');
  expect(
    dueDate(
      { stages },
      { dueDates: { manager_review: day('2026-02-20') } },
      'manager_review',
    )?.toISOString(),
  ).toContain('2026-02-20');
  expect(currentStage({ stages }, day('2026-01-01'))).toBeNull();
});

describe('resolveParticipants', () => {
  const now = day('2026-06-01');
  const participation = {
    scope: 'all' as const,
    departmentIds: [],
    jobTypes: [],
    addedIds: [],
    removedIds: [],
  };

  it('leaves out people who are leaving, on probation, new or removed, and says why', () => {
    const people = directory([
      person('in'),
      person('leaving', { onNotice: true }),
      person('probation', { onProbation: true }),
      person('new', { employmentDate: day('2026-05-20') }),
      person('removed'),
      person('gone', { active: false }),
    ]);
    const { included, excluded } = resolveParticipants(
      people,
      {
        type: 'annual',
        participation: { ...participation, removedIds: ['removed'] },
      },
      now,
    );
    expect(included.map((item) => item.id)).toEqual(['in']);
    expect(
      Object.fromEntries(excluded.map((item) => [item.person.id, item.reason])),
    ).toEqual({
      leaving: 'on_notice',
      probation: 'on_probation',
      new: 'joined_recently',
      removed: 'removed',
    });
  });

  it('takes only people on probation in a probation cycle', () => {
    const people = directory([
      person('in'),
      person('probation', { onProbation: true }),
    ]);
    expect(
      resolveParticipants(
        people,
        { type: 'probation', participation },
        now,
      ).included.map((item) => item.id),
    ).toEqual(['probation']);
  });
});

it('never makes someone’s manager or themselves their second reviewer', () => {
  const people = [
    person('head'),
    person('a'),
    person('b', { managerId: 'head' }),
  ];
  expect(secondReviewerFor(directory(people), people[1]!)?.id).toBe('head');
  expect(secondReviewerFor(directory(people), people[2]!)).toBeNull();
  expect(secondReviewerFor(directory(people), people[0]!)).toBeNull();
});
