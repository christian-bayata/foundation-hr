import type { Settings, WeightSet } from './settings.defaults';

type Scorecard = Settings['bsc'];

export interface WeightedPerspective {
  key: string;
  name: string;
  weight: number;
}

/** Whether a set still names exactly the perspectives in use. */
export const fitsPerspectives = (
  weights: Record<string, number>,
  perspectives: { key: string }[],
): boolean =>
  Object.keys(weights).length === perspectives.length &&
  perspectives.every(({ key }) => typeof weights[key] === 'number');

/** The weights a department or job title works to: its own, or the standard. */
export function perspectivesFor(
  bsc: Scorecard,
  who: { departmentId?: string | null; jobTitleCode?: string | null },
): WeightedPerspective[] {
  const matches = (set: WeightSet) =>
    bsc.weightsVaryBy === 'department'
      ? set.departmentId !== null && set.departmentId === who.departmentId
      : bsc.weightsVaryBy === 'job_family' &&
        Boolean(who.jobTitleCode) &&
        set.jobTitleCodes.includes(who.jobTitleCode!);
  const own = bsc.weightSets.find(
    (set) => matches(set) && fitsPerspectives(set.weights, bsc.perspectives),
  );
  return own
    ? bsc.perspectives.map((item) => ({
        ...item,
        weight: own.weights[item.key]!,
      }))
    : bsc.perspectives;
}
