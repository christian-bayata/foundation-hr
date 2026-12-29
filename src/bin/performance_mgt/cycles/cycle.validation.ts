import * as Joi from 'joi';
import { JobType } from '../../core_hr/employee/enum/employee.enum';
import {
  bandsSchema,
  STAGE_OWNERS,
  weightsSchema,
} from '../settings/settings.validation';
import {
  changedNote,
  date,
  exportKeys,
  idQuery,
  note,
  objectId,
  oneOf,
  paging,
  query,
  reasonBody,
  text,
} from '../shared/util/validation';
import { CYCLE_STATUSES, CYCLE_TYPES, FRAMEWORKS } from './cycle.schema';

const ids = () => Joi.array().items(objectId()).unique().max(5000);
const stages = Joi.array()
  .items(
    Joi.object({
      key: Joi.string()
        .pattern(/^[a-z][a-z0-9_]{0,39}$/)
        .required(),
      name: text(80).required(),
      owner: oneOf(STAGE_OWNERS).required(),
      startDate: date().required(),
      endDate: date().required(),
    }),
  )
  .min(1)
  .max(15);
const participation = Joi.object({
  scope: oneOf(['all', 'departments', 'employment_type']).required(),
  departmentIds: ids()
    .default([])
    .when('scope', { is: 'departments', then: Joi.array().min(1).required() }),
  jobTypes: Joi.array()
    .items(oneOf(Object.values(JobType)))
    .unique()
    .default([])
    .when('scope', {
      is: 'employment_type',
      then: Joi.array().min(1).required(),
    }),
  addedIds: ids().default([]),
  removedIds: ids().default([]),
});

export const cycleQuery = idQuery('cycleId');
export const listCyclesQuery = query({
  ...paging,
  status: oneOf(CYCLE_STATUSES),
  type: oneOf(CYCLE_TYPES),
  framework: oneOf(FRAMEWORKS),
  stage: Joi.string().max(40),
});
export const addCycleBody = Joi.object({
  name: text(120).required(),
  description: note(1000),
  type: oneOf(CYCLE_TYPES).required(),
  framework: oneOf(FRAMEWORKS).required(),
  periodStart: date().required(),
  periodEnd: date().greater(Joi.ref('periodStart')).required(),
  /** Used to lay out the default stages when `stages` is left out. */
  firstStageStart: date(),
  stages,
  participation: participation.default({
    scope: 'all',
    departmentIds: [],
    jobTypes: [],
    addedIds: [],
    removedIds: [],
  }),
  bands: bandsSchema,
  weights: weightsSchema,
});
export const updateCycleBody = Joi.object({
  name: text(120),
  description: changedNote(1000),
  type: oneOf(CYCLE_TYPES),
  framework: oneOf(FRAMEWORKS),
  periodStart: date(),
  periodEnd: date(),
  participation,
  bands: bandsSchema,
  weights: weightsSchema,
}).min(1);
export const updateStagesBody = Joi.object({ stages: stages.required() });
export const duplicateCycleBody = Joi.object({
  name: text(120).required(),
  periodStart: date().required(),
  periodEnd: date().greater(Joi.ref('periodStart')).required(),
  firstStageStart: date(),
});
export const cancelCycleBody = reasonBody({
  confirmName: Joi.string().required(),
});
export const participantsQuery = idQuery('cycleId', {
  ...paging,
  departmentId: objectId(),
  managerId: objectId(),
  status: Joi.string().max(40),
});
export const updateParticipantsBody = Joi.object({
  addIds: ids().default([]),
  removeIds: ids().default([]),
  reason: note(500),
}).custom((value, helpers) =>
  value.addIds.length + value.removeIds.length
    ? value
    : helpers.message({ custom: 'Choose someone to add or remove' }),
);
export const previewParticipantsBody = Joi.object({
  type: oneOf(CYCLE_TYPES).required(),
  participation: participation.required(),
});
export const assignReviewersBody = Joi.object({
  assignments: Joi.array()
    .items(
      Joi.object({
        employeeId: objectId().required(),
        secondReviewerId: objectId().required(),
      }),
    )
    .min(1)
    .max(500)
    .unique('employeeId')
    .required(),
});
export const sendReminderBody = Joi.object({
  personIds: ids(),
  message: note(1000),
  email: Joi.boolean().default(true),
});
export const messageBody = Joi.object({
  audience: oneOf([
    'participants',
    'managers',
    'second_reviewers',
    'everyone',
  ]).required(),
  subject: text(150).required(),
  message: text(3000).required(),
  email: Joi.boolean().default(true),
});
export const exportCycleQuery = idQuery('cycleId', exportKeys);
