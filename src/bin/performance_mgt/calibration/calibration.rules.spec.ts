import { DEFAULT_SETTINGS } from '../settings/settings.defaults';
import {
  discussReasons,
  distribution,
  groupedDistribution,
  needsChair,
  signersFor,
  voteProblem,
  panelMisfits,
} from './calibration.rules';

const { bands } = DEFAULT_SETTINGS.ratings;
const rules = DEFAULT_SETTINGS.calibration;
const rated = (
  band: string,
  overall: number,
  self: number | null = null,
  previousBand: string | null = null,
): any => ({
  band,
  previousBand,
  scores: { overall },
  selfScores: self === null ? null : { overall: self },
});
const session: any = {
  panel: [
    { id: 'chair', chair: true },
    { id: 'a', chair: false },
    { id: 'b', chair: false },
  ],
};
const item = (over = {}): any => ({
  person: { id: 'p', name: 'P' },
  managerId: 'm',
  secondReviewerId: 's',
  ...over,
});

it('lists people worth discussing', () => {
  expect(discussReasons(rated('meets', 55), bands, rules.discuss)).toEqual([]);
  expect(
    discussReasons(rated('improvement', 20), bands, rules.discuss),
  ).toEqual(['lowest_band']);
  expect(discussReasons(rated('exceeds', 84), bands, rules.discuss)).toEqual([
    'near_band_line',
  ]);
  expect(discussReasons(rated('meets', 55, 70), bands, rules.discuss)).toEqual([
    'self_rating_gap',
  ]);
  expect(
    discussReasons(
      rated('meets', 55, null, 'outstanding'),
      bands,
      rules.discuss,
    ),
  ).toEqual(['moved_two_bands']);
});

it('keeps people out of votes they have a stake in', () => {
  expect(voteProblem('a', session, item())).toBeNull();
  expect(voteProblem('x', session, item())).toMatch(/panel/);
  expect(voteProblem('a', session, item({ managerId: 'a' }))).toMatch(
    /not vote/,
  );
  expect(voteProblem('a', session, item({ secondReviewerId: 'a' }))).toMatch(
    /not vote/,
  );
  expect(
    voteProblem('a', session, item({ person: { id: 'a', name: 'A' } })),
  ).toMatch(/own rating/);
});

it('needs the chair for a move of two bands', () => {
  expect(needsChair(session, 1, ['a', 'b'])).toBe(false);
  expect(needsChair(session, -2, ['a', 'b'])).toBe(true);
  expect(needsChair(session, 2, ['chair', 'b'])).toBe(false);
});

it('holds only large groups against the guide', () => {
  const keys = Array.from({ length: 50 }, (_, i) =>
    i < 25 ? 'meets' : 'exceeds',
  );
  const shape = distribution(keys, bands, 3, 50);
  expect(shape.find((band) => band.key === 'meets')).toMatchObject({
    people: 25,
    percent: 50,
    withinGuide: true,
  });
  expect(shape.find((band) => band.key === 'exceeds')?.withinGuide).toBe(false);
  expect(
    distribution(keys.slice(1), bands, 3, 50).every(
      (band) => band.withinGuide === null,
    ),
  ).toBe(true);
});

it('hides groups of fewer than five, whatever the setting says', () => {
  const people = [...Array(5).fill('big'), ...Array(4).fill('small')];
  const groups = groupedDistribution(
    people,
    (name) => name,
    () => 'meets',
    bands,
    rules,
    2,
  );
  expect(groups).toEqual([
    expect.objectContaining({ group: 'big', people: 5, hidden: false }),
    { group: 'small', people: null, hidden: true, bands: null },
  ]);
});

it('lets no one sign off a group they rated or belong to', () => {
  expect(signersFor(['m', 's', 'p', 'free'], [item()] as any)).toEqual({
    signers: ['free'],
    sittingOut: ['m', 's', 'p'],
  });
});

it('keeps people who do not fit the chosen composition off the panel', () => {
  const members = ['head', 'admin', 'lead', 'other'].map((id) => ({ id }));
  const misfits = (composition: Parameters<typeof panelMisfits>[1]) =>
    panelMisfits(members, composition, {
      head: (id) => id === 'head',
      admin: new Set(['admin', 'lead']),
      hrLead: new Set(['lead']),
    }).map((member) => member.id);
  expect(misfits('hod_and_admin')).toEqual(['other']);
  expect(misfits('hod_and_hr_lead')).toEqual(['admin', 'other']);
  expect(misfits('hod_only')).toEqual(['admin', 'lead', 'other']);
});
