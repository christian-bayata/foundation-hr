import { addDays, endOfDay } from '../shared/util/format';
import type { ImprovementPlan, PlanArea } from './improvement-plan.schema';

/** Adds working days, Monday to Friday, ending at the close of the last one. */
export function addWorkingDays(start: Date, days: number): Date {
  let date = new Date(start);
  for (let left = days; left > 0;) {
    date = addDays(date, 1);
    if (![0, 6].includes(date.getUTCDay())) left -= 1;
  }
  return endOfDay(date);
}

/**
 * Whether a figure moved towards the baseline, which makes it easier to
 * reach. Areas in words cannot be compared, so the employee agrees them again.
 */
export function isFairer(
  area: Pick<PlanArea, 'kind' | 'baseline' | 'target'>,
  next: string | number,
): boolean {
  if (area.kind === 'words') return true;
  const [baseline, target, value] = [
    Number(area.baseline),
    Number(area.target),
    Number(next),
  ];
  return target >= baseline
    ? value <= target && value >= baseline
    : value >= target && value <= baseline;
}

/** What is missing before a plan can be opened. */
export function openingGaps(
  plan: Pick<ImprovementPlan, 'areas' | 'support' | 'managerId' | 'person'>,
  requireSupport: boolean,
): string[] {
  const gaps: string[] = [];
  if (!plan.areas.length) gaps.push('Add at least one area to improve');
  if (plan.areas.length > 3) gaps.push('A plan has at most three areas');
  if (
    plan.areas.some(
      (area) =>
        area.baseline === '' ||
        area.target === '' ||
        area.baseline === area.target,
    )
  ) {
    gaps.push('Every area needs a starting point and a different target');
  }
  if (requireSupport && !plan.support.length)
    gaps.push('Add at least one kind of support');
  if (!plan.managerId || plan.managerId === plan.person.id)
    gaps.push('Choose who manages the plan');
  return gaps;
}

export const outcomeOf = (
  areas: Pick<PlanArea, 'reached'>[],
): 'met' | 'not_met' =>
  areas.length > 0 && areas.every((area) => area.reached === true)
    ? 'met'
    : 'not_met';
