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
import { FEEDBACK_STATUSES, RELATIONSHIPS } from './feedback.schema';

const ids = (max: number) =>
  Joi.array().items(objectId()).unique().min(1).max(max);
const NOMINATED = RELATIONSHIPS.filter(
  (item) => item !== 'self' && item !== 'line_manager',
);

export const feedbackCycleQuery = idQuery('feedbackCycleId');
export const listFeedbackQuery = query({
  ...paging,
  status: oneOf(FEEDBACK_STATUSES),
});
export const addFeedbackCycleBody = Joi.object({
  name: text(120).required(),
  description: note(1000),
  appraisalCycleId: objectId().allow(null).default(null),
  questionSetId: objectId(),
  subjectIds: ids(1000).required(),
  nominationsDue: date().required(),
  closesOn: date().greater(Joi.ref('nominationsDue')).required(),
  managersAt: date().greater(Joi.ref('closesOn')).required(),
  subjectsAt: date().min(Joi.ref('managersAt')).required(),
  minReportResponses: Joi.number().integer().max(20),
  minGroupResponses: Joi.number().integer().max(10),
});
export const updateFeedbackCycleBody = Joi.object({
  name: text(120),
  description: changedNote(1000),
  questionSetId: objectId(),
  nominationsDue: date(),
  closesOn: date(),
  managersAt: date(),
  subjectsAt: date(),
  minReportResponses: Joi.number().integer().max(20),
  minGroupResponses: Joi.number().integer().max(10),
}).min(1);
export const subjectQuery = idQuery('subjectId');
export const listSubjectsQuery = idQuery('feedbackCycleId', {
  ...paging,
  status: oneOf([
    'not_started',
    'raters_chosen',
    'minimum_reached',
    'more_needed',
    'to_review',
    'approved',
    'held',
    'excluded',
    'goals_agreed',
    'no_goals_agreed',
    'follow_up',
  ]),
});
export const addSubjectBody = Joi.object({
  subjectIds: ids(200).required(),
  reason: oneOf([
    'joined_leadership',
    'returned_from_leave',
    'changed_role',
    'missed_at_setup',
  ]).required(),
});
export const excludeSubjectBody = Joi.object({
  reason: oneOf([
    'on_long_leave',
    'leaving',
    'changed_role',
    'too_few_raters',
    'other',
  ]).required(),
  note: note(500),
});
export const extendSubjectBody = reasonBody({ dueDate: date().required() });
export const listRatersQuery = idQuery('feedbackCycleId', {
  ...paging,
  subjectId: objectId(),
  relationship: oneOf(RELATIONSHIPS),
  status: oneOf([
    'awaiting_approval',
    'waiting',
    'started',
    'submitted',
    'declined',
    'no_reply',
  ]),
});
export const nominateBody = Joi.object({
  raters: Joi.array()
    .items(
      Joi.object({
        personId: objectId().required(),
        relationship: oneOf(NOMINATED).required(),
      }),
    )
    .min(1)
    .max(14)
    .unique('personId')
    .required(),
});
export const approveRatersBody = Joi.object({
  raterIds: ids(14).required(),
  reason: note(500),
});
export const raterQuery = idQuery('raterId');
export const rejectRaterBody = Joi.object({
  reason: oneOf([
    'has_not_worked_together',
    'too_many_from_one_group',
    'conflict_of_interest',
    'other',
  ]).required(),
});
export const removeRaterBody = Joi.object({
  reason: oneOf([
    'on_leave',
    'left_company',
    'has_not_worked_together',
    'conflict_of_interest',
    'other',
  ]).required(),
});
export const declineRequestBody = reasonBody();
export const remindRatersBody = Joi.object({
  raterIds: ids(1000),
  message: note(1000),
});
const answers = Joi.array()
  .items(
    Joi.object({
      questionId: objectId().required(),
      rating: Joi.number().integer().min(1).max(5).allow(null).default(null),
      text: note(4000),
    }),
  )
  .unique('questionId')
  .max(50)
  .required();
export const responseBody = Joi.object({ answers });
export const holdReportBody = reasonBody();
export const conversationBody = Joi.object({
  heldAt: date().max('now').required(),
  notes: note(5000),
  goals: Joi.array()
    .items(text(200))
    .max(2)
    .default([])
    .messages({ 'array.max': 'Agree at most two development goals' }),
  followUp: Joi.boolean().default(false),
});
