import * as Joi from 'joi';
import {
  date,
  exportKeys,
  file,
  idQuery,
  note,
  objectId,
  oneOf,
  paging,
  query,
  reasonBody,
  text,
} from '../shared/util/validation';
import { APPRAISAL_STATUSES, RECOMMENDATIONS } from './appraisal.schema';

const behaviours = () =>
  Joi.array()
    .items(
      Joi.object({
        key: Joi.string().max(40).required(),
        rating: Joi.number().integer().min(0).max(10).allow(null).default(null),
        comment: note(2000),
      }),
    )
    .unique('key')
    .max(20)
    .default([]);

export const appraisalQuery = idQuery('appraisalId');
const filters = {
  cycleId: objectId().required(),
  view: oneOf(['mine', 'team', 'second_review', 'all']).default('all'),
  status: oneOf([
    ...APPRAISAL_STATUSES,
    'released',
    'acknowledged',
    'no_response',
    'appeal_open',
    'appeal_decided',
  ]),
  band: Joi.string().max(40),
  departmentId: objectId(),
  managerId: objectId(),
};
export const listAppraisalsQuery = query({ ...paging, ...filters });
export const exportAppraisalsQuery = query({ ...filters, ...exportKeys });
export const stageCountsQuery = query({
  cycleId: filters.cycleId,
  view: filters.view,
});
export const selfReviewBody = Joi.object({
  goals: Joi.array()
    .items(
      Joi.object({
        goalId: objectId().required(),
        actual: Joi.number().min(-1e12).max(1e12).allow(null),
        comment: note(2000),
      }),
    )
    .unique('goalId')
    .max(50)
    .default([]),
  behaviours: behaviours(),
  summary: note(5000),
});
export const managerReviewBody = selfReviewBody.keys({
  leadership: behaviours(),
  recommendations: Joi.array()
    .items(oneOf(RECOMMENDATIONS))
    .unique()
    .default([]),
  recommendationNote: note(2000),
});
export const secondAgreeBody = Joi.object({
  comment: note(2000),
  recommendations: Joi.array()
    .items(oneOf(RECOMMENDATIONS))
    .unique()
    .default([]),
});
export const evidenceBody = Joi.object({
  files: Joi.array().items(file()).min(1).max(10).required(),
  goalId: objectId().allow(null).default(null),
});
export const evidenceQuery = idQuery('appraisalId', {
  evidenceId: objectId().required(),
});
export const commentBody = Joi.object({
  text: text(3000).required(),
  visibility: oneOf(['internal', 'shared']).default('internal'),
});
export const extendBody = reasonBody({
  stage: oneOf([
    'goal_setting',
    'self_assessment',
    'manager_review',
  ]).required(),
  dueDate: date().required(),
});
export const exemptBody = Joi.object({
  reason: oneOf([
    'no_agreed_goals',
    'joined_too_late',
    'on_long_leave',
    'leaving_before_results',
  ]).required(),
  note: note(1000),
});
export const reassignBody = reasonBody({
  secondReviewerId: objectId().required(),
});
export const planConversationBody = Joi.object({
  plannedFor: date().required(),
});
export const logConversationBody = Joi.object({
  heldAt: date().max('now').required(),
  notes: note(5000),
});
export const acknowledgeBody = Joi.object({ comment: note(3000) });

export const signOffQuery = query({ cycleId: objectId().required() });
export const signBody = Joi.object({ sessionId: objectId().required() });
export const returnBody = reasonBody({ sessionId: objectId().required() });
export const releaseBody = Joi.object({
  managersAt: date().required(),
  employeesAt: date().min(Joi.ref('managersAt')).required(),
  respondBy: date().greater(Joi.ref('employeesAt')),
});
export const listAppealsQuery = query({
  ...paging,
  cycleId: objectId().required(),
  status: oneOf(['open', 'assigned', 'decided']),
});
export const appealQuery = idQuery('appealId');
export const addAppealBody = Joi.object({
  reason: text(5000).required(),
  evidence: Joi.array().items(file()).max(10).default([]),
});
export const assignAppealBody = Joi.object({
  reviewerId: objectId().required(),
});
export const statementBody = Joi.object({ text: text(5000).required() });
export const decideAppealBody = Joi.object({
  outcome: oneOf(['upheld', 'changed']).required(),
  band: Joi.string()
    .max(40)
    .when('outcome', {
      is: 'changed',
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  explanation: text(5000).required(),
});
