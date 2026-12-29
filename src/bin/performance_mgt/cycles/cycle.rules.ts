import type { Directory, Person } from '../shared/people/people.service';
import { joinedWithin } from '../shared/people/people.service';
import type { Settings } from '../settings/settings.defaults';
import { addDays, endOfDay } from '../shared/util/format';
import type { Appraisal } from '../appraisals/appraisal.schema';
import { Cycle, CycleStage, Participation, STAGE } from './cycle.schema';

export const NEW_JOINER_DAYS = 30;

/** Why the stages cannot be used as they are, or null when they can. */
export function stageProblem(stages: CycleStage[]): string | null {
  if (!stages.length) return 'Add at least one stage';
  if (new Set(stages.map((stage) => stage.key)).size !== stages.length)
    return 'Two stages have the same key';
  for (const [i, stage] of stages.entries()) {
    if (stage.endDate < stage.startDate)
      return `${stage.name} ends before it starts`;
    const before = stages[i - 1];
    if (before && stage.startDate <= endOfDay(before.endDate)) {
      return `${stage.name} overlaps ${before.name}. Stages must follow each other.`;
    }
  }
  const order = Object.values(STAGE) as string[];
  const builtIn = stages
    .map((stage) => order.indexOf(stage.key))
    .filter((index) => index >= 0);
  if (builtIn.some((index, i) => i > 0 && index < builtIn[i - 1]!))
    return 'The built-in stages are out of order';
  if (!stages.some((stage) => stage.key === STAGE.MANAGER))
    return 'A cycle needs a manager review stage';
  if (
    stages.some((stage) => stage.key === STAGE.SIGN_OFF) &&
    !stages.some((stage) => stage.key === STAGE.CALIBRATION)
  ) {
    return 'Final sign-off needs a calibration stage before it';
  }
  return null;
}

export const managersCanSee = (
  cycle: Pick<Cycle, 'release'>,
  now = new Date(),
): boolean => Boolean(cycle.release && cycle.release.managersAt <= now);
export const employeesCanSee = (
  cycle: Pick<Cycle, 'release'>,
  now = new Date(),
): boolean => Boolean(cycle.release && cycle.release.employeesAt <= now);

/** Lays the default stages end to end from a start date. */
export function planStages(
  template: Settings['workflow']['stages'],
  start: Date,
): CycleStage[] {
  let next = new Date(start);
  return template.map(({ key, name, owner, days }) => {
    const stage = {
      key,
      name,
      owner,
      startDate: next,
      endDate: addDays(next, days - 1),
    };
    next = addDays(next, days);
    return stage;
  });
}

/** Moves stages to a new start date, keeping their lengths and gaps. */
export function shiftStages(stages: CycleStage[], start: Date): CycleStage[] {
  const offset = stages.length
    ? start.getTime() - stages[0]!.startDate.getTime()
    : 0;
  const move = (value: Date) => new Date(value.getTime() + offset);
  return stages.map((stage) => ({
    ...stage,
    startDate: move(stage.startDate),
    endDate: move(stage.endDate),
  }));
}

export const stageOf = (
  cycle: Pick<Cycle, 'stages'>,
  key: string,
): CycleStage | undefined => cycle.stages.find((stage) => stage.key === key);

export const hasOpened = (
  cycle: Pick<Cycle, 'stages'>,
  key: string,
  now = new Date(),
): boolean => {
  const stage = stageOf(cycle, key);
  return Boolean(stage && stage.startDate <= now);
};

/** The latest stage that has started; null before the first one opens. */
export function currentStage(
  cycle: Pick<Cycle, 'stages'>,
  now = new Date(),
): CycleStage | null {
  return (
    [...cycle.stages].reverse().find((stage) => stage.startDate <= now) ?? null
  );
}

export const dueDate = (
  cycle: Pick<Cycle, 'stages'>,
  appraisal: Pick<Appraisal, 'dueDates'>,
  key: string,
): Date | null => {
  const due = appraisal.dueDates?.[key] ?? stageOf(cycle, key)?.endDate;
  return due ? endOfDay(new Date(due)) : null;
};

export interface Excluded {
  person: Person;
  reason: 'removed' | 'on_probation' | 'on_notice' | 'joined_recently';
}

/** Who takes part, and who in scope does not and why. */
export function resolveParticipants(
  directory: Directory,
  cycle: { type: string; participation: Participation },
  now = new Date(),
): { included: Person[]; excluded: Excluded[] } {
  const { scope, departmentIds, jobTypes, addedIds, removedIds } =
    cycle.participation;
  const forProbation = cycle.type === 'probation';
  const included: Person[] = [];
  const excluded: Excluded[] = [];

  for (const person of directory.employees()) {
    const inScope =
      addedIds.includes(person.id) ||
      scope === 'all' ||
      (scope === 'departments' &&
        departmentIds.includes(person.departmentId ?? '')) ||
      (scope === 'employment_type' && jobTypes.includes(person.jobType ?? ''));
    if (!inScope || (forProbation && !person.onProbation)) continue;

    const reason: Excluded['reason'] | null = removedIds.includes(person.id)
      ? 'removed'
      : person.onNotice
        ? 'on_notice'
        : !forProbation && person.onProbation
          ? 'on_probation'
          : !forProbation && joinedWithin(person, NEW_JOINER_DAYS, now)
            ? 'joined_recently'
            : null;
    if (reason) excluded.push({ person, reason });
    else included.push(person);
  }
  return { included, excluded };
}

/** The head of the person's department, unless that is their own manager. */
export function secondReviewerFor(
  directory: Directory,
  person: Person,
): Person | null {
  const head = directory.get(directory.department(person.departmentId)?.headId);
  return head && canSecondReview(directory, person, head) ? head : null;
}

export const canSecondReview = (
  directory: Directory,
  person: Person,
  reviewer: Person,
): boolean =>
  reviewer.id !== person.id &&
  reviewer.id !== person.managerId &&
  directory.isHead(reviewer.id);
