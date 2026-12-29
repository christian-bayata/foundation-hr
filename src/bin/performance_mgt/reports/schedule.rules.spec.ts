import { retentionCutoff } from '../shared/jobs/retention.service';
import { nextRun } from './schedule.rules';

const at = (text: string) => new Date(text);
const run = (
  frequency: any,
  hour: number,
  after: string,
  last: string | null = null,
) =>
  nextRun(
    { frequency, hour, lastRunAt: last ? at(last) : null },
    at(after),
  ).toISOString();

it('sends weekly on Monday at the chosen hour in West Africa Time', () => {
  expect(run('weekly', 8, '2026-06-03T10:00:00Z')).toBe(
    '2026-06-08T07:00:00.000Z',
  );
  expect(run('weekly', 8, '2026-06-08T06:59:00Z')).toBe(
    '2026-06-08T07:00:00.000Z',
  );
  expect(run('weekly', 8, '2026-06-08T07:00:00Z')).toBe(
    '2026-06-15T07:00:00.000Z',
  );
});

it('leaves two weeks between sends', () => {
  expect(
    run('every_two_weeks', 12, '2026-06-08T11:03:00Z', '2026-06-08T11:03:00Z'),
  ).toBe('2026-06-22T11:00:00.000Z');
});

it('sends monthly on the first', () => {
  expect(run('monthly', 17, '2026-12-10T00:00:00Z')).toBe(
    '2027-01-01T16:00:00.000Z',
  );
  expect(run('monthly', 17, '2026-12-01T10:00:00Z')).toBe(
    '2026-12-01T16:00:00.000Z',
  );
});

it('counts retention in whole months', () => {
  expect(
    retentionCutoff(at('2028-02-29T00:00:00Z'), 12).toISOString(),
  ).toContain('2027-02-28');
  expect(
    retentionCutoff(at('2026-06-15T00:00:00Z'), 84).toISOString(),
  ).toContain('2019-06-15');
});
