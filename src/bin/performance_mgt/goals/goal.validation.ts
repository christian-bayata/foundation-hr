import * as Joi from 'joi';
import { KpiType } from '../shared/util/scoring';
import {
  changedNote,
  date,
  idQuery,
  note,
  objectId,
  oneOf,
  paging,
  percent,
  query,
  reasonBody,
  text,
} from '../shared/util/validation';
import { CONFIDENCE, GOAL_LEVELS, GOAL_STATUSES } from './goal.schema';

const amount = () => Joi.number().min(-1e12).max(1e12);
const keyResult = Joi.object({
  id: objectId(),
  title: text(200).required(),
  start: amount().default(0),
  target: amount()
    .invalid(Joi.ref('start'))
    .required()
    .messages({ 'any.invalid': 'A key result must move from its start' }),
  unit: note(30),
});
const FREQUENCIES = [
  'monthly',
  'quarterly',
  'bi_annually',
  'annually',
] as const;

/** `noteOf` decides what leaving a note out means: null when adding, no change when updating. */
const fields = (noteOf: (max: number) => Joi.AnySchema) => ({
  title: text(200),
  description: noteOf(2000),
  parentId: objectId().allow(null),
  weight: percent(),
  perspective: Joi.string().max(40),
  measure: noteOf(500),
  kpiMetric: noteOf(120),
  kpiType: oneOf(KpiType),
  target: amount(),
  threshold: amount().allow(null),
  unit: noteOf(30),
  frequency: oneOf(FREQUENCIES),
  source: noteOf(120),
  desiredResults: noteOf(1000),
  why: noteOf(1000),
  startDate: date().allow(null),
  endDate: date().allow(null),
  checkIn: oneOf(['weekly', 'every_two_weeks', 'monthly']),
  keyResults: Joi.array().items(keyResult).max(10),
});

export const goalQuery = idQuery('goalId');
export const listGoalsQuery = query({
  ...paging,
  cycleId: objectId().required(),
  level: oneOf(GOAL_LEVELS).required(),
  departmentId: objectId(),
  ownerId: objectId(),
  perspective: Joi.string().max(40),
  status: oneOf([...GOAL_STATUSES, 'in_progress']),
});
export const addGoalBody = Joi.object({
  ...fields(note),
  title: text(200).required(),
  cycleId: objectId().required(),
  level: oneOf(GOAL_LEVELS).required(),
  departmentId: objectId().when('level', {
    is: 'department',
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),
  /** Left out, the goal is the caller's own. */
  ownerId: objectId().when('level', { not: 'employee', then: Joi.forbidden() }),
});
export const updateGoalBody = Joi.object({
  ...fields(changedNote),
  active: Joi.boolean(),
}).min(1);
export const removeGoalBody = Joi.object({
  confirmTitle: Joi.string().required(),
});

const sheet = {
  cycleId: objectId().required(),
  level: oneOf(GOAL_LEVELS).required(),
  departmentId: objectId().when('level', {
    is: 'department',
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),
  ownerId: objectId().when('level', { not: 'employee', then: Joi.forbidden() }),
};
export const sheetBody = Joi.object(sheet);
export const sendBackBody = reasonBody(sheet);
export const groupQuery = idQuery('cycleId', {
  ...paging,
  status: oneOf(['not_started', 'drafting', 'waiting', 'sent_back', 'agreed']),
  departmentId: objectId(),
  managerId: objectId(),
});
export const checkInBody = Joi.object({
  actual: amount(),
  keyResults: Joi.array()
    .items(
      Joi.object({
        id: objectId().required(),
        current: amount().required(),
        confidence: oneOf(CONFIDENCE),
      }),
    )
    .min(1)
    .max(10)
    .unique('id'),
  note: note(1000),
}).xor('actual', 'keyResults');
export const templateQuery = query({
  framework: oneOf(['bsc', 'okr']).default('bsc'),
});
export const bulkBody = Joi.object({
  cycleId: objectId().required(),
  csv: Joi.string().max(20 * 1024 * 1024),
  dryRun: Joi.boolean().default(false),
});
