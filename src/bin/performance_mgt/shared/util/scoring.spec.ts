import { DEFAULT_SETTINGS } from '../../settings/settings.defaults';
import {
  attainment,
  bandFor,
  bandShift,
  KpiType,
  overallScore,
  scoreKpi,
  weighted,
} from './scoring';

const bands = DEFAULT_SETTINGS.ratings.bands;

describe('scoreKpi', () => {
  it.each([
    [KpiType.HIGHER_IS_BETTER, 100, 90, undefined, 90],
    [KpiType.HIGHER_IS_BETTER, 100, 130, undefined, 100],
    [KpiType.LESS_IS_MORE, 10, 20, undefined, 50],
    [KpiType.LESS_IS_MORE, 10, 5, undefined, 100],
    [KpiType.LESS_OR_NOTHING, 10, 11, undefined, 0],
    [KpiType.ALL_OR_NOTHING, 10, 9.9, undefined, 0],
    [KpiType.ALL_OR_NOTHING, 10, 10, undefined, 100],
    [KpiType.NEGATIVE, 100, 70, undefined, -30],
    [KpiType.THRESHOLD, 100, 59, 60, 0],
    [KpiType.THRESHOLD, 100, 60, 60, 60],
    [KpiType.RATING_SCALE, 5, 4, undefined, 80],
  ])(
    '%s with target %s and result %s',
    (kpiType, target, actual, threshold, expected) => {
      expect(scoreKpi({ kpiType, target, threshold }, actual)).toBe(expected);
    },
  );

  it('gives credit above target only up to the cap', () => {
    const kpi = { kpiType: KpiType.HIGHER_IS_BETTER, target: 100 };
    expect(scoreKpi(kpi, 115, 120)).toBeCloseTo(115);
    expect(scoreKpi(kpi, 150, 120)).toBe(120);
  });
});

describe('attainment', () => {
  it('measures from the start, also when the target is lower', () => {
    expect(attainment({ start: 10, target: 3 }, 6.5)).toBe(0.5);
    expect(attainment({ start: 0, target: 10 }, 15)).toBe(1);
    expect(attainment({ start: 0, target: 10 }, 15, false)).toBe(1.5);
  });
});

describe('overall score and band', () => {
  it('is empty while a weighted part is missing', () => {
    expect(
      weighted([
        { score: null, weight: 1 },
        { score: 50, weight: 1 },
      ]),
    ).toBeNull();
    expect(
      overallScore(
        { goals: 80, competencies: null, leadership: null },
        { goals: 100, competencies: 0, leadership: 0 },
      ),
    ).toBe(80);
  });

  it('does not lose a band to rounding, and does not round a score up into one', () => {
    const score = overallScore(
      { goals: 85, competencies: 85, leadership: 85 },
      { goals: 60, competencies: 25, leadership: 15 },
    );
    expect(bandFor(score, bands)?.key).toBe('outstanding');
    expect(bandFor(84.9, bands)?.key).toBe('exceeds');
    expect(bandFor(0, bands)?.key).toBe('improvement');
    expect(bandFor(null, bands)).toBeNull();
  });

  it('counts how far a rating moved', () => {
    expect(bandShift('improvement', 'exceeds', bands)).toBe(2);
    expect(bandShift('outstanding', 'exceeds', bands)).toBe(-1);
  });
});
