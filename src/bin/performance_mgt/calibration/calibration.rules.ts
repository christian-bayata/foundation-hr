import type { Appraisal } from '../appraisals/appraisal.schema';
import type { Settings } from '../settings/settings.defaults';
import type { Stored } from '../shared/repository/org.repository';
import { share } from '../shared/util/format';
import { Band, bandRank, bandShift } from '../shared/util/scoring';
import type { CalibrationSession, DiscussReason } from './session.schema';

/** The fewest people a group needs before its figures are shown. */
export const MIN_GROUP = 5;

type Rated = Pick<Appraisal, 'band' | 'previousBand' | 'scores' | 'selfScores'>;

/** Why the panel should talk about someone. Empty when it need not. */
export function discussReasons(
  item: Rated,
  bands: Band[],
  rules: Settings['calibration']['discuss'],
): DiscussReason[] {
  const reasons: DiscussReason[] = [];
  const score = item.scores?.overall ?? null;
  if (!item.band || score === null) return reasons;

  if (rules.lowestBand && bandRank(item.band, bands) === bands.length - 1)
    reasons.push('lowest_band');
  const lines = bands.map((band) => band.minScore).filter((line) => line > 0);
  if (
    rules.nearBandLine &&
    lines.some((line) => Math.abs(score - line) <= rules.nearBandPoints)
  )
    reasons.push('near_band_line');
  const self = item.selfScores?.overall ?? null;
  if (
    rules.selfRatingGap &&
    self !== null &&
    Math.abs(self - score) >= rules.selfRatingGapPoints
  )
    reasons.push('self_rating_gap');
  if (
    rules.movedTwoBands &&
    item.previousBand &&
    bandRank(item.previousBand, bands) >= 0 &&
    Math.abs(bandShift(item.previousBand, item.band, bands)) >= 2
  ) {
    reasons.push('moved_two_bands');
  }
  return reasons;
}

/** Why someone may not vote on a person's band, or null when they may. */
export function voteProblem(
  voterId: string,
  session: Pick<CalibrationSession, 'panel'>,
  appraisal: Pick<Appraisal, 'person' | 'managerId' | 'secondReviewerId'>,
): string | null {
  if (!session.panel.some((member) => member.id === voterId))
    return 'Only panel members can move ratings';
  if (appraisal.person.id === voterId)
    return 'You cannot vote on your own rating';
  if (appraisal.managerId === voterId)
    return `You manage ${appraisal.person.name}, so you can speak but not vote`;
  if (appraisal.secondReviewerId === voterId)
    return `You reviewed ${appraisal.person.name}, so you can speak but not vote`;
  return null;
}

type Composition = Settings['calibration']['panelComposition'];

/** Members who do not fit the panel the settings ask for. */
export function panelMisfits<T extends { id: string }>(
  members: T[],
  composition: Composition,
  is: {
    head: (id: string) => boolean;
    admin: Set<string>;
    hrLead: Set<string>;
  },
): T[] {
  const also =
    composition === 'hod_and_admin'
      ? is.admin
      : composition === 'hod_and_hr_lead'
        ? is.hrLead
        : new Set<string>();
  return members.filter(
    (member) => !is.head(member.id) && !also.has(member.id),
  );
}

/** A move of two bands or more needs the chair to propose or confirm it. */
export function needsChair(
  session: Pick<CalibrationSession, 'panel'>,
  shift: number,
  voterIds: string[],
): boolean {
  const chair = session.panel.find((member) => member.chair)?.id;
  return Math.abs(shift) >= 2 && !voterIds.includes(chair ?? '');
}

export interface BandShare {
  key: string;
  name: string;
  people: number;
  percent: number;
  guidePercent: number;
  difference: number;
  /** Null when the group is too small to hold against the guide. */
  withinGuide: boolean | null;
}

export function distribution(
  bandKeys: (string | null)[],
  bands: Band[],
  tolerance: number,
  smallest: number,
): BandShare[] {
  const rated = bandKeys.filter(Boolean);
  return bands.map((band) => {
    const people = rated.filter((key) => key === band.key).length;
    const percent = share(people, rated.length);
    const difference = Math.round((percent - band.guidePercent) * 10) / 10;
    return {
      key: band.key,
      name: band.name,
      people,
      percent,
      guidePercent: band.guidePercent,
      difference,
      withinGuide:
        rated.length >= smallest ? Math.abs(difference) <= tolerance : null,
    };
  });
}

/** Splits people into groups, hiding any with too few people to stay private. */
export function groupedDistribution<T>(
  items: T[],
  groupOf: (item: T) => string | null,
  bandOf: (item: T) => string | null,
  bands: Band[],
  settings: Settings['calibration'],
  minimum = MIN_GROUP,
) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = groupOf(item) ?? 'Not recorded';
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups]
    .map(([group, members]) => {
      const hidden = members.length < Math.max(minimum, MIN_GROUP);
      return {
        group,
        // A small group's exact size could itself point at someone.
        people: hidden ? null : members.length,
        hidden,
        bands: hidden
          ? null
          : distribution(
              members.map(bandOf),
              bands,
              settings.tolerance,
              settings.smallestSessionToCompare,
            ),
      };
    })
    .sort((a, b) => a.group.localeCompare(b.group));
}

export function tenureGroup(
  start: Date | null,
  now = new Date(),
): string | null {
  if (!start) return null;
  const years =
    (now.getTime() - new Date(start).getTime()) / (365.25 * 86_400_000);
  return years < 1
    ? 'Under 1 year'
    : years < 3
      ? '1 to 3 years'
      : years < 5
        ? '3 to 5 years'
        : 'Over 5 years';
}

/**
 * Committee members who have to sign: everyone except those who reviewed,
 * manage or are themselves part of the group being signed.
 */
export function signersFor(
  committeeIds: string[],
  appraisals: Pick<
    Stored<Appraisal>,
    'person' | 'managerId' | 'secondReviewerId'
  >[],
): { signers: string[]; sittingOut: string[] } {
  const involved = new Set(
    appraisals.flatMap((item) => [
      item.person.id,
      item.managerId,
      item.secondReviewerId,
    ]),
  );
  return {
    signers: committeeIds.filter((id) => !involved.has(id)),
    sittingOut: committeeIds.filter((id) => involved.has(id)),
  };
}
