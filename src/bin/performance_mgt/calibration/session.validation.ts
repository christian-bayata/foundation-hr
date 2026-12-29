import * as Joi from 'joi';
import {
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
import { DISCUSS_REASONS, SESSION_STATUSES } from './session.schema';

const ids = (max: number) => Joi.array().items(objectId()).unique().max(max);
const MOVE_REASONS = [
  'harder_goals',
  'new_evidence',
  'scored_differently',
  'behaviours_not_reflected',
  'other',
] as const;
const RAISE_REASONS = [
  'scored_differently',
  'big_change',
  'new_evidence',
  'department_mismatch',
  'other',
] as const;

export const sessionQuery = idQuery('sessionId');
export const listSessionsQuery = query({
  ...paging,
  cycleId: objectId().required(),
  status: oneOf([...SESSION_STATUSES, 'overdue', 'reviews_late']),
});
export const addSessionBody = Joi.object({
  cycleId: objectId().required(),
  name: text(120).required(),
  departmentIds: ids(100).min(1).required(),
  panelIds: ids(20).min(2).required(),
  chairId: objectId().required(),
  scheduledFor: date().required(),
  dueBy: date().min(Joi.ref('scheduledFor')),
});
export const updateSessionBody = Joi.object({
  name: text(120),
  departmentIds: ids(100).min(1),
  panelIds: ids(20).min(2),
  chairId: objectId(),
  scheduledFor: date(),
  dueBy: date(),
}).min(1);
export const finaliseBody = Joi.object({ guideNote: note(2000) });
export const discussQuery = idQuery('sessionId', {
  ...paging,
  reason: oneOf(DISCUSS_REASONS),
  status: oneOf(['to_discuss', 'waiting', 'discussed']),
});
export const appraisalInSession = idQuery('sessionId', {
  appraisalId: objectId().required(),
});
export const raiseBody = Joi.object({
  appraisalId: objectId().required(),
  reason: oneOf(RAISE_REASONS).required(),
  note: note(1000),
});
export const noteBody = Joi.object({ text: text(3000).required() });
export const keepBody = Joi.object({ note: note(2000) });
export const proposeBody = Joi.object({
  appraisalId: objectId().required(),
  toBand: Joi.string().max(40).required(),
  reason: oneOf(MOVE_REASONS).required(),
  justification: text(3000).required(),
  employeeReason: text(2000).required(),
});
export const moveQuery = idQuery('sessionId', {
  moveId: objectId().required(),
});
export const declineBody = reasonBody();
export const participantsQuery = idQuery('sessionId', {
  ...paging,
  band: Joi.string().max(40),
  managerId: objectId(),
});
export const distributionQuery = idQuery('sessionId', {
  by: oneOf(['band', 'department', 'manager', 'fairness']).default('band'),
});
export const exportSessionQuery = idQuery('sessionId', exportKeys);
export const departmentNoteBody = Joi.object({ text: text(3000).required() });
