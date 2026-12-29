import type { Relationship } from './feedback.schema';
import {
  anonymousGroups,
  buildReport,
  johariOf,
  johariWindow,
} from './report.rules';

const rules = {
  minReportResponses: 5,
  minGroupResponses: 3,
  anonymity: 'except_line_manager',
} as const;
const give = (
  relationship: Relationship,
  rating: number,
  text = `${relationship} words`,
): any => ({
  relationship,
  answers: [
    { questionId: 'q', rating, text: null },
    { questionId: 'w', rating: null, text },
  ],
});
const many = (relationship: Relationship, count: number, rating = 4) =>
  Array.from({ length: count }, () => give(relationship, rating));
const questions: any = [
  { id: 'q', text: 'Listens', type: 'rating', competencyId: null },
  { id: 'w', text: 'Keep doing', type: 'written', competencyId: null },
];
const sizes = (responses: any[], over = {}) => {
  const { groups, withheld } = anonymousGroups(responses, {
    ...rules,
    ...over,
  } as any);
  return {
    groups: Object.fromEntries(
      groups.map((group) => [group.key, group.responses.length]),
    ),
    withheld,
  };
};

describe('anonymity', () => {
  it('shows groups that are large enough on their own', () => {
    expect(sizes([...many('peer', 3), ...many('direct_report', 4)])).toEqual({
      groups: { peer: 3, direct_report: 4 },
      withheld: 0,
    });
  });

  it('joins small groups together', () => {
    expect(sizes([...many('peer', 2), ...many('direct_report', 1)])).toEqual({
      groups: { peers_and_others: 3 },
      withheld: 0,
    });
  });

  it('joins a larger group too, so one person cannot be found by subtraction', () => {
    expect(
      sizes([
        ...many('peer', 5),
        ...many('direct_report', 3),
        ...many('cross_functional', 1),
      ]),
    ).toEqual({
      groups: { peer: 5, peers_and_others: 4 },
      withheld: 0,
    });
  });

  it('leaves out responses that cannot be hidden', () => {
    expect(sizes([...many('line_manager', 1), ...many('peer', 2)])).toEqual({
      groups: { line_manager: 1 },
      withheld: 2,
    });
  });

  it('can hide the line manager as well', () => {
    expect(
      sizes([...many('line_manager', 1), ...many('peer', 3)], {
        anonymity: 'all_hidden',
      }),
    ).toEqual({ groups: { peers_and_others: 4 }, withheld: 0 });
  });
});

describe('buildReport', () => {
  it('needs enough responses, not counting the person themselves', () => {
    expect(
      buildReport(
        [give('self', 5), ...many('peer', 4)],
        questions,
        new Map(),
        rules as any,
      ),
    ).toEqual({ ready: false, responses: 4, needed: 5 });
  });

  it('keeps withheld responses out of every average and comment', () => {
    const report: any = buildReport(
      [
        give('self', 5),
        ...many('line_manager', 3, 5),
        give('peer', 1, 'peer secret'),
        give('peer', 1, 'peer secret'),
      ],
      questions,
      new Map(),
      rules as any,
    );
    expect(report).toMatchObject({
      ready: true,
      withheld: 2,
      overall: 5,
      selfOverall: 5,
    });
    expect(JSON.stringify(report)).not.toContain('peer secret');
  });

  it('puts competencies in the Johari window', () => {
    expect([
      johariOf(4, 4),
      johariOf(3, 4),
      johariOf(4, 3),
      johariOf(3, 3),
    ]).toEqual(['open', 'blind_spot', 'hidden', 'unknown']);
    const report: any = buildReport(
      [give('self', 2), ...many('peer', 5, 5)],
      questions,
      new Map(),
      rules as any,
    );
    expect(johariWindow(report).blindSpot).toHaveLength(1);
  });
});
