import { DEFAULT_SETTINGS, Settings } from '../settings/settings.defaults';
import type { Actor } from '../shared/access/actor';
import {
  present,
  reviewGaps,
  scoreReview,
  viewerOf,
  Viewer,
  missingEvidence,
} from './appraisal.rules';

const weights = { goals: 60, competencies: 25, leadership: 15 };
const day = (offset: number) => new Date(Date.UTC(2026, 5, 1 + offset));
const now = day(0);
const review = (rating: number | null = 4): any => ({
  goals: [
    {
      goalId: 'g',
      title: 'Goal',
      weight: 100,
      actual: 9,
      score: 90,
      comment: 'manager on goal',
    },
  ],
  behaviours: DEFAULT_SETTINGS.coreValues.values.map(({ key }) => ({
    key,
    rating,
    comment: 'c',
  })),
  leadership: [{ key: 'leads_others', rating, comment: 'c' }],
  summary: 'manager summary',
  recommendations: ['promotion'],
  recommendationNote: 'private recommendation',
  savedAt: now,
  submittedAt: now,
});
const appraisal = (over = {}): any => ({
  _id: 'a',
  person: { id: 'employee' },
  managerId: 'manager',
  secondReviewerId: 'second',
  status: 'signed_off',
  self: {
    ...review(),
    summary: 'self summary',
    recommendations: [],
    recommendationNote: null,
  },
  selfScores: { overall: 80 },
  manager: review(),
  secondReview: { recommendations: ['promotion'] },
  scores: { goals: 90, competencies: 80, leadership: 80, overall: 86 },
  band: 'outstanding',
  finalBand: 'exceeds',
  finalReason: 'reason for the employee',
  evidence: [],
  comments: [
    { text: 'internal words', visibility: 'internal' },
    { text: 'shared words', visibility: 'shared' },
  ],
  ...over,
});
const cycle = (managers: number | null, employees = 1): any => ({
  _id: 'c',
  bands: DEFAULT_SETTINGS.ratings.bands,
  release:
    managers === null
      ? null
      : {
          managersAt: day(managers),
          employeesAt: day(employees),
          respondBy: day(20),
        },
});
const see = (
  viewer: Viewer,
  when: any,
  over = {},
  settings: Settings = DEFAULT_SETTINGS,
): any => present(appraisal(over), when, settings, viewer, now);

describe('what an employee sees', () => {
  it('is only their own part before results are out', () => {
    for (const when of [cycle(null), cycle(-1, 1)]) {
      const view = see('employee', when);
      expect(view).toMatchObject({
        review: null,
        result: null,
        comments: [],
        resultsOut: false,
      });
      expect(JSON.stringify(view)).not.toMatch(
        /manager summary|exceeds|outstanding|words/,
      );
    }
  });

  it('is the final result afterwards, never internal notes or recommendations', () => {
    const view = see('employee', cycle(-2, -1));
    expect(view.result).toMatchObject({
      band: { key: 'exceeds' },
      reason: 'reason for the employee',
    });
    expect(JSON.stringify(view)).not.toMatch(
      /internal words|private recommendation|promotion|outstanding/,
    );
  });
});

it('shows managers a calibrated result only from their release date', () => {
  expect(see('manager', cycle(1, 2)).result).toBeNull();
  expect(see('manager', cycle(-1, 2)).result.band.key).toBe('exceeds');
});

it('hides drafts from everyone but their author', () => {
  const draft = { ...review(), submittedAt: null };
  expect(
    see('second_reviewer', cycle(null), { manager: draft }).review,
  ).toBeNull();
  expect(see('admin', cycle(null), { manager: draft }).review).toBeNull();
  expect(see('manager', cycle(null), { manager: draft }).review).not.toBeNull();
  expect(
    see('manager', cycle(null), { self: { ...review(), submittedAt: null } })
      .self,
  ).toBeNull();
});

it('hides recommendations from the panel', () => {
  expect(JSON.stringify(see('panel', cycle(null)))).not.toMatch(
    /private recommendation|promotion/,
  );
});

it('treats an admin as an employee on their own appraisal', () => {
  const actor = (over: Partial<Actor>) =>
    ({ id: 'x', isAdmin: false, isViewer: false, ...over }) as Actor;
  expect(viewerOf(actor({ id: 'employee', isAdmin: true }), appraisal())).toBe(
    'employee',
  );
  expect(viewerOf(actor({ isViewer: true }), appraisal())).toBe('admin');
  expect(viewerOf(actor({ id: 'manager' }), appraisal())).toBe('manager');
  expect(viewerOf(actor({}), appraisal())).toBeNull();
  expect(viewerOf(actor({}), appraisal(), ['x'])).toBe('panel');
  expect(viewerOf(actor({ departmentPeople: ['employee'] }), appraisal())).toBe(
    'head',
  );
});

it('scores each part by weight and lists what is missing', () => {
  expect(scoreReview(review(4), DEFAULT_SETTINGS, weights, 'manager')).toEqual({
    goals: 90,
    competencies: 80,
    leadership: 80,
    overall: 86,
  });
  expect(
    scoreReview(review(null), DEFAULT_SETTINGS, weights, 'manager').overall,
  ).toBeNull();
  expect(reviewGaps(review(4), DEFAULT_SETTINGS, weights, 'manager')).toEqual(
    [],
  );
  expect(
    reviewGaps(
      { ...review(null), summary: null },
      DEFAULT_SETTINGS,
      weights,
      'manager',
    ),
  ).toHaveLength(3);
});

it('asks for a file on goals whose data source needs evidence', () => {
  const goals = [
    { _id: 'a', title: 'By hand', source: 'Entered by hand' },
    { _id: 'b', title: 'From CRM', source: 'CRM' },
    { _id: 'c', title: 'No source', source: null },
  ];
  const review: any = { goals: goals.map((item) => ({ goalId: item._id })) };
  const missing = (files: { goalId: string | null }[], settings: any) =>
    missingEvidence(review, goals, files, settings);
  expect(missing([], DEFAULT_SETTINGS)).toEqual(['By hand']);
  expect(missing([{ goalId: null }], DEFAULT_SETTINGS)).toEqual(['By hand']);
  expect(missing([{ goalId: 'a' }], DEFAULT_SETTINGS)).toEqual([]);
  const { general } = DEFAULT_SETTINGS;
  expect(
    missing([], {
      ...DEFAULT_SETTINGS,
      general: {
        ...general,
        appraisals: { ...general.appraisals, evidenceAllowed: false },
      },
    }),
  ).toEqual([]);
});
