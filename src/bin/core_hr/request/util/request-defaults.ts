import { SystemRole } from '../../../generic/auth/enum/role.enum';
import {
  RequestType,
  RequestTypeDirection,
} from '../../../generic/setting/request-management/enum/request-management.enum';

// 1: routes, templates and types are seeded (once; never again, so what an
//    organization deletes or edits stays that way).
// 2: every type keeps its own editable list of fields.
export const SEEDED_VERSION = 1;
export const REQUEST_DEFAULTS_VERSION = 2;

const { HR_ADMIN, DEPT_MANAGER, FINANCE, IT_ADMIN } = SystemRole;

export const DEFAULT_ROUTES: { name: string; approvers: SystemRole[] }[] = [
  { name: 'HR only', approvers: [HR_ADMIN] },
  { name: 'Manager → HR', approvers: [DEPT_MANAGER, HR_ADMIN] },
  {
    name: 'Manager → HR → Finance',
    approvers: [DEPT_MANAGER, HR_ADMIN, FINANCE],
  },
  { name: 'Manager → Finance', approvers: [DEPT_MANAGER, FINANCE] },
  { name: 'Exit', approvers: [DEPT_MANAGER, HR_ADMIN, FINANCE, IT_ADMIN] },
];

const BOTH = [SystemRole.EMPLOYEE, HR_ADMIN];
const HR_SIGNS = [HR_ADMIN];

// Stored exactly as written: the frontend builds the letter from these.
export const DEFAULT_TEMPLATES: {
  name: string;
  signatories: SystemRole[];
  body: string;
}[] = [
  {
    name: 'Revised agreement',
    signatories: BOTH,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms a change to your employment agreement as {{job_title}} in the {{department}} department. The details of the change are set out in your request and any documents attached to it.\n\nAll other terms of your employment are unchanged.',
  },
  {
    name: 'Agreement extension letter',
    signatories: BOTH,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms that your employment agreement as {{job_title}} has been extended. The new end date and any other details are set out in your request and any documents attached to it.\n\nAll other terms of your employment are unchanged.',
  },
  {
    name: 'New agreement',
    signatories: BOTH,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms that your employment agreement as {{job_title}} in the {{department}} department has been renewed. The dates and terms of the new agreement are set out in your request and any documents attached to it.',
  },
  {
    name: 'Confirmation letter',
    signatories: BOTH,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nWe are pleased to confirm that you have completed your probationary period, and your appointment as {{job_title}} in the {{department}} department is now confirmed.\n\nCongratulations, and thank you for your work so far.',
  },
  {
    name: 'Probation extension letter',
    signatories: BOTH,
    body: "{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nFollowing your review, your probationary period as {{job_title}} has been extended. The new end date is set out in your request.\n\nYour line manager will go through what's expected during this period. All other terms of your employment are unchanged.",
  },
  {
    name: 'Mobility letter',
    signatories: BOTH,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms a change to your role. Your new position, department and start date are set out in your request and any documents attached to it.\n\nAll other terms of your employment are unchanged unless we have told you otherwise in writing.',
  },
  {
    name: 'Performance improvement plan',
    signatories: [SystemRole.EMPLOYEE, DEPT_MANAGER],
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms that a performance improvement plan has been put in place to help you meet the expectations of your role as {{job_title}}. The areas of concern, objectives, support and review date are set out in your request.\n\nWe will meet on the review date to look at your progress together.',
  },
  {
    name: 'Query letter',
    signatories: HR_SIGNS,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis is a formal query. The details, including the date of the incident and when your response is due, are set out in your request.\n\nPlease respond in writing by the date given.',
  },
  {
    name: 'Exit letter',
    signatories: HR_SIGNS,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nThis letter confirms that your employment as {{job_title}} in the {{department}} department is ending. Your last working day is set out in your request.\n\nWe will contact you separately about your final settlement and the return of company property.',
  },
  {
    name: 'Offer withdrawal letter',
    signatories: HR_SIGNS,
    body: '{{today}}\nRef: {{request_id}}\n\nDear {{employee_name}},\n\nWe regret to inform you that our offer of employment for the role of {{job_title}} has been withdrawn.\n\nThank you for your interest in joining us.',
  },
  {
    name: 'Proof of employment',
    signatories: HR_SIGNS,
    body: '{{today}}\nRef: {{request_id}}\n\nTo whom it may concern,\n\nThis is to confirm that {{employee_name}} (employee ID {{employee_id}}) is employed by us as {{job_title}} in the {{department}} department on a {{employment_type}} basis.',
  },
];

const HR = [SystemRole.COMPANY_OWNER, HR_ADMIN, SystemRole.HR_OPS];
const HR_AND_MANAGERS = [...HR, DEPT_MANAGER];
const EMPLOYEE = [SystemRole.EMPLOYEE];

export interface DefaultRequestType {
  type: RequestType;
  description: string;
  category: string;
  direction: RequestTypeDirection;
  raisers: SystemRole[];
  route: string;
  template: string | null;
  attachmentsRequired: boolean;
  restricted: boolean;
}

const to = (
  type: RequestType,
  description: string,
  category: string,
  raisers: SystemRole[],
  route: string,
  template: string | null,
  attachmentsRequired: boolean,
  restricted = false,
): DefaultRequestType => ({
  type,
  description,
  category,
  direction: RequestTypeDirection.TO_EMPLOYEE,
  raisers,
  route,
  template,
  attachmentsRequired,
  restricted,
});

const from = (
  type: RequestType,
  description: string,
  category: string,
  route: string,
  template: string | null,
  attachmentsRequired: boolean,
): DefaultRequestType => ({
  type,
  description,
  category,
  direction: RequestTypeDirection.FROM_EMPLOYEE,
  raisers: EMPLOYEE,
  route,
  template,
  attachmentsRequired,
  restricted: false,
});

export const DEFAULT_REQUEST_TYPES: DefaultRequestType[] = [
  to(
    RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT,
    'Change salary, job title or benefits',
    'contract',
    HR,
    'Manager → HR → Finance',
    'Revised agreement',
    false,
  ),
  to(
    RequestType.EMPLOYMENT_AGREEMENT_EXTENSION,
    'Extend an agreement for a set period',
    'contract',
    HR,
    'Manager → HR',
    'Agreement extension letter',
    false,
  ),
  to(
    RequestType.EMPLOYMENT_AGREEMENT_RENEWAL,
    'Start a new agreement after one ends',
    'contract',
    HR,
    'Manager → HR',
    'New agreement',
    false,
  ),
  to(
    RequestType.PROBATION_CONFIRMATION_LETTER,
    'Confirm an employee has passed probation',
    'employee_lifecycle',
    HR_AND_MANAGERS,
    'Manager → HR',
    'Confirmation letter',
    true,
  ),
  to(
    RequestType.PROBATION_EXTENSION,
    'Extend a probation for a set period',
    'employee_lifecycle',
    HR_AND_MANAGERS,
    'Manager → HR',
    'Probation extension letter',
    true,
  ),
  to(
    RequestType.EMPLOYEE_MOBILITY,
    'Promotion, transfer or redeployment',
    'general',
    HR,
    'Manager → HR → Finance',
    'Mobility letter',
    false,
  ),
  to(
    RequestType.PERFORMANCE_IMPROVEMENT_PLAN,
    'Set objectives and a review date',
    'performance',
    HR_AND_MANAGERS,
    'Manager → HR',
    'Performance improvement plan',
    true,
  ),
  to(
    RequestType.QUERY_REQUEST,
    'Raise a formal query with an employee',
    'employee_relations',
    HR_AND_MANAGERS,
    'Manager → HR',
    'Query letter',
    true,
  ),
  to(
    RequestType.EMPLOYEE_TERMINATION,
    'End employment and start the exit process',
    'general',
    HR,
    'Exit',
    'Exit letter',
    true,
    true,
  ),
  to(
    RequestType.CANCEL_HIRE_BEFORE_START_DATE,
    'Withdraw an offer before day one',
    'onboarding',
    HR,
    'Manager → HR',
    'Offer withdrawal letter',
    false,
    true,
  ),
  from(
    RequestType.CHANGE_OF_ADDRESS,
    "Update an employee's home address",
    'employee_data',
    'HR only',
    null,
    true,
  ),
  from(
    RequestType.STAFF_DATA_UPDATE,
    'Correct personal or bank details',
    'employee_data',
    'HR only',
    null,
    true,
  ),
  from(
    RequestType.REIMBURSEMENT,
    'Claim back money spent on work',
    'finance',
    'Manager → Finance',
    null,
    true,
  ),
  from(
    RequestType.EMPLOYMENT_LETTER_REQUEST,
    'Ask for a letter confirming employment',
    'documents',
    'HR only',
    'Proof of employment',
    false,
  ),
  from(
    RequestType.RIGHT_TO_WORK,
    'Submit a work permit or residence document',
    'compliance',
    'HR only',
    null,
    true,
  ),
];

/** Old approver keys and the system role each now means. */
export const LEGACY_APPROVER_ROLES: Record<string, SystemRole | null> = {
  line_manager: DEPT_MANAGER,
  head_of_department: DEPT_MANAGER,
  hr: HR_ADMIN,
  finance: FINANCE,
  it: IT_ADMIN,
  employee: null,
};

/** A route the spec asks to delete rather than convert. */
export const RETIRED_ROUTE_NAME = 'HOD to manager';
