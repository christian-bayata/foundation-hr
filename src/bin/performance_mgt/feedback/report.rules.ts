import type { Question } from '../settings/settings.schema';
import { average, round } from '../shared/util/format';
import type {
  FeedbackCycle,
  FeedbackResponse,
  Relationship,
} from './feedback.schema';

/** At or above this, a competency counts as seen. */
export const JOHARI_LINE = 4;
const DEVELOP_LINE = 3;

type Given = Pick<FeedbackResponse, 'relationship' | 'answers'>;
type Rules = Pick<
  FeedbackCycle,
  'minReportResponses' | 'minGroupResponses' | 'anonymity'
>;

export interface RaterGroup {
  key: Relationship | 'peers_and_others';
  name: string;
  responses: Given[];
}

const NAMES: Record<RaterGroup['key'], string> = {
  self: 'Self',
  line_manager: 'Line manager',
  peer: 'Peers',
  direct_report: 'Direct reports',
  cross_functional: 'Cross-functional',
  peers_and_others: 'Peers and others',
};

/**
 * Puts responses in groups nobody can be picked out of. A group below the
 * minimum joins the others; if they are still too few together, the smallest
 * remaining group joins as well, so the small one cannot be worked out by
 * subtraction. Responses that still cannot be hidden are left out altogether.
 */
export function anonymousGroups(
  responses: Given[],
  rules: Rules,
): { groups: RaterGroup[]; withheld: number } {
  const of = (relationship: Relationship) =>
    responses.filter((item) => item.relationship === relationship);
  const group = (key: RaterGroup['key'], members: Given[]): RaterGroup => ({
    key,
    name: NAMES[key],
    responses: members,
  });
  const named =
    rules.anonymity === 'except_line_manager' ? of('line_manager') : [];
  const hidden: Relationship[] = ['peer', 'direct_report', 'cross_functional'];
  if (rules.anonymity === 'all_hidden') hidden.push('line_manager');

  const all = hidden
    .map((key) => group(key, of(key)))
    .filter((item) => item.responses.length > 0);
  const large = all
    .filter((item) => item.responses.length >= rules.minGroupResponses)
    .sort((a, b) => b.responses.length - a.responses.length);
  const joined = all
    .filter((item) => item.responses.length < rules.minGroupResponses)
    .flatMap((item) => item.responses);
  while (
    joined.length > 0 &&
    joined.length < rules.minGroupResponses &&
    large.length > 0
  ) {
    joined.push(...large.pop()!.responses);
  }

  const groups = [...large];
  let withheld = 0;
  if (joined.length >= rules.minGroupResponses)
    groups.push(group('peers_and_others', joined));
  else withheld = joined.length;
  if (named.length) groups.unshift(group('line_manager', named));
  return { groups, withheld };
}

const ratingOf = (responses: Given[], questionIds: string[]): number | null => {
  const values = responses.flatMap((item) =>
    item.answers
      .filter(
        (answer) =>
          questionIds.includes(answer.questionId) && answer.rating !== null,
      )
      .map((answer) => answer.rating!),
  );
  const mean = average(values);
  return mean === null ? null : round(mean, 2);
};

export type Theme = 'strength' | 'mixed' | 'to_develop';
export type Johari = 'open' | 'blind_spot' | 'hidden' | 'unknown';

export const themeOf = (rating: number): Theme =>
  rating >= JOHARI_LINE
    ? 'strength'
    : rating < DEVELOP_LINE
      ? 'to_develop'
      : 'mixed';

/** `blind_spot`: others see it and the person does not. `hidden`: the reverse. */
export const johariOf = (self: number, others: number): Johari =>
  others >= JOHARI_LINE
    ? self >= JOHARI_LINE
      ? 'open'
      : 'blind_spot'
    : self >= JOHARI_LINE
      ? 'hidden'
      : 'unknown';

export function buildReport(
  responses: Given[],
  questions: Question[],
  competencyNames: Map<string, string>,
  rules: Rules,
) {
  const self = responses.filter((item) => item.relationship === 'self');
  const others = responses.filter((item) => item.relationship !== 'self');
  if (others.length < rules.minReportResponses) {
    return {
      ready: false as const,
      responses: others.length,
      needed: rules.minReportResponses,
    };
  }

  const { groups, withheld } = anonymousGroups(others, rules);
  const shown = groups.flatMap((group) => group.responses);
  const rated = questions.filter((question) => question.type === 'rating');
  const keys = [
    ...new Set(rated.map((question) => question.competencyId ?? question.id)),
  ];
  const competencies = keys.map((key) => {
    const related = rated.filter(
      (question) => (question.competencyId ?? question.id) === key,
    );
    const ids = related.map((question) => question.id);
    const selfRating = ratingOf(self, ids);
    const othersRating = ratingOf(shown, ids);
    return {
      key,
      name: competencyNames.get(key) ?? related[0]!.text,
      self: selfRating,
      others: othersRating,
      gap:
        selfRating === null || othersRating === null
          ? null
          : round(selfRating - othersRating, 2),
      theme: othersRating === null ? null : themeOf(othersRating),
      johari:
        selfRating === null || othersRating === null
          ? null
          : johariOf(selfRating, othersRating),
      groups: groups.map((group) => ({
        key: group.key,
        name: group.name,
        rating: ratingOf(group.responses, ids),
      })),
    };
  });

  const allRated = rated.map((question) => question.id);
  return {
    ready: true as const,
    responses: others.length,
    withheld,
    overall: ratingOf(shown, allRated),
    selfOverall: ratingOf(self, allRated),
    groups: groups.map(({ key, name, responses: members }) => ({
      key,
      name,
      responses: members.length,
      rating: ratingOf(members, allRated),
    })),
    competencies,
    questions: rated.map((question) => ({
      id: question.id,
      text: question.text,
      self: ratingOf(self, [question.id]),
      others: ratingOf(shown, [question.id]),
    })),
    comments: questions
      .filter((question) => question.type === 'written')
      .map((question) => ({
        id: question.id,
        question: question.text,
        self: self.flatMap((item) =>
          item.answers
            .filter(
              (answer) => answer.questionId === question.id && answer.text,
            )
            .map((answer) => answer.text!),
        ),
        // Sorted, so the order says nothing about who wrote what or when.
        groups: groups.map((group) => ({
          key: group.key,
          name: group.name,
          texts: group.responses
            .flatMap((item) =>
              item.answers
                .filter(
                  (answer) => answer.questionId === question.id && answer.text,
                )
                .map((answer) => answer.text!),
            )
            .sort((a, b) => a.localeCompare(b)),
        })),
      })),
  };
}

export type Report = ReturnType<typeof buildReport>;
export const johariWindow = (report: Extract<Report, { ready: true }>) => {
  const pick = (area: Johari) =>
    report.competencies
      .filter((item) => item.johari === area)
      .map(({ key, name, self, others }) => ({ key, name, self, others }));
  return {
    line: JOHARI_LINE,
    open: pick('open'),
    blindSpot: pick('blind_spot'),
    hidden: pick('hidden'),
    unknown: pick('unknown'),
  };
};
