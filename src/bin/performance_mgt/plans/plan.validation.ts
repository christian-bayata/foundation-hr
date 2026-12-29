import * as Joi from 'joi';
import {
  changedNote,
  date,
  idQuery,
  note,
  objectId,
  oneOf,
  paging,
  query,
  reasonBody,
  text,
} from '../shared/util/validation';
import { GOAL_CATEGORIES } from './development-plan.schema';
import { PLAN_STATUSES } from './improvement-plan.schema';
import { REQUEST_STATUSES } from './plan-request.schema';

const LENGTHS = [30, 60, 90];
const value = Joi.when('kind', {
  is: 'figure',
  then: Joi.number().min(-1e12).max(1e12).required(),
  otherwise: text(500).required(),
});
const areas = Joi.array()
  .items(
    Joi.object({
      id: objectId(),
      title: text(200).required(),
      kind: oneOf(['figure', 'words']).required(),
      baseline: value,
      target: value,
      unit: note(30),
    }),
  )
  .min(1)
  .max(3);
const support = Joi.array()
  .items(
    Joi.object({
      id: objectId(),
      title: text(300).required(),
      owner: note(120),
    }),
  )
  .max(10);

// Improvement plans
export const planQuery = idQuery('planId');
export const requestQuery = idQuery('requestId');
export const listRequestsQuery = query({
  ...paging,
  status: oneOf(REQUEST_STATUSES),
});
export const addRequestBody = Joi.object({
  employeeId: objectId().required(),
  reason: text(3000).required(),
});
export const listPlansQuery = query({
  ...paging,
  status: oneOf([...PLAN_STATUSES, 'overdue']),
  managerId: objectId(),
  departmentId: objectId(),
});
export const addPlanBody = Joi.object({
  employeeId: objectId(),
  requestId: objectId(),
  managerId: objectId(),
  reason: text(3000),
  areas: areas.default([]),
  support: support.default([]),
  lengthDays: Joi.number().valid(...LENGTHS),
})
  .xor('employeeId', 'requestId')
  .with('employeeId', 'reason');
export const updatePlanBody = Joi.object({
  reason: text(3000),
  areas,
  support,
  lengthDays: Joi.number().valid(...LENGTHS),
  managerId: objectId(),
}).min(1);
export const acknowledgeBody = Joi.object({
  answer: oneOf(['agree', 'disagree_in_part']).required(),
  comment: note(3000).when('answer', {
    is: 'disagree_in_part',
    then: text(3000).required(),
  }),
});
export const recordMeetingBody = Joi.object({
  heldAt: date().max('now').required(),
  notes: text(3000).required(),
});
export const checkInBody = Joi.object({
  heldAt: date().max('now').required(),
  notes: text(5000).required(),
  areas: Joi.array()
    .items(
      Joi.object({
        areaId: objectId().required(),
        current: Joi.alternatives(Joi.number(), text(500))
          .allow(null)
          .default(null),
        onTrack: Joi.boolean().required(),
      }),
    )
    .unique('areaId')
    .max(3)
    .default([]),
});
export const employeeNoteBody = Joi.object({ text: text(3000).required() });
export const supportQuery = idQuery('planId', {
  supportId: objectId().required(),
});
export const pauseBody = Joi.object({
  confirmNoHealthDetails: Joi.boolean().valid(true).required(),
  note: note(300),
});
export const extendBody = reasonBody({
  days: Joi.number().integer().min(1).max(90).required(),
});
export const changeManagerBody = reasonBody({
  managerId: objectId().required(),
});
export const closeBody = Joi.object({
  areas: Joi.array()
    .items(
      Joi.object({
        areaId: objectId().required(),
        reached: Joi.boolean().required(),
        current: Joi.alternatives(Joi.number(), text(500))
          .allow(null)
          .default(null),
      }),
    )
    .unique('areaId')
    .min(1)
    .max(3)
    .required(),
  note: text(3000).required(),
});

// Development plans
const goalFields = {
  title: text(200),
  skill: note(80),
  category: oneOf(GOAL_CATEGORIES),
  actions: note(2000),
  dueDate: date().allow(null).default(null),
};
const goal = Joi.object({
  ...goalFields,
  title: goalFields.title.required(),
  category: goalFields.category.required(),
});
export const listDevelopmentQuery = query({
  ...paging,
  view: oneOf(['mine', 'team', 'all']).default('all'),
  status: oneOf(['active', 'finished']),
  departmentId: objectId(),
});
export const addDevelopmentBody = Joi.object({
  employeeId: objectId(),
  goals: Joi.array().items(goal).max(10).default([]),
  private: Joi.boolean().default(false),
});
export const updateDevelopmentBody = Joi.object({
  goals: Joi.array()
    .items(
      goal.keys({
        id: objectId(),
        status: oneOf(['not_started', 'in_progress', 'done']).default(
          'not_started',
        ),
      }),
    )
    .max(10),
  finished: Joi.boolean(),
}).min(1);
export const suggestBody = goal;
export const answerQuery = idQuery('planId', { itemId: objectId().required() });
export const answerBody = Joi.object({ accept: Joi.boolean().required() });
export const privacyBody = Joi.object({ private: Joi.boolean().required() });
export const updateNoteBody = Joi.object({
  text: text(3000).required(),
  goalId: objectId().allow(null).default(null),
});
export const conversationBody = Joi.object({
  heldAt: date().max('now').required(),
  notes: note(5000),
});
export const offerBody = Joi.object({ text: text(1000).required() });
export const templateQuery = idQuery('templateId');
export const listTemplatesQuery = query({
  ...paging,
  status: oneOf(['draft', 'published', 'archived']),
});
export const addTemplateBody = Joi.object({
  name: text(120).required(),
  description: note(500),
  mode: oneOf(['pick', 'all']).default('pick'),
  goals: Joi.array().items(goal).min(1).max(10).required(),
});
export const updateTemplateBody = Joi.object({
  name: text(120),
  description: changedNote(500),
  mode: oneOf(['pick', 'all']),
  goals: Joi.array().items(goal).min(1).max(10),
}).min(1);
export const assignTemplateBody = Joi.object({
  employeeIds: Joi.array()
    .items(objectId())
    .unique()
    .min(1)
    .max(500)
    .required(),
});
export const afterFeedbackQuery = idQuery('feedbackCycleId');
