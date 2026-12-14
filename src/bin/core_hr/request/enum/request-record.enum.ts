export enum RequestStatus {
  DRAFT = 'draft',
  AWAITING_EMPLOYEE = 'awaiting_employee',
  IN_REVIEW = 'in_review',
  AWAITING_SIGNATURES = 'awaiting_signatures',
  QUERIED = 'queried',
  COMPLETED = 'completed',
  DECLINED = 'declined',
  WITHDRAWN = 'withdrawn',
}

export enum ApproverStatus {
  PENDING = 'pending',
  CURRENT = 'current',
  APPROVED = 'approved',
  DECLINED = 'declined',
  AUTO = 'auto',
}

export enum SignatureStatus {
  PENDING = 'pending',
  SIGNED = 'signed',
  AUTO = 'auto',
}

export enum EmployeeStepStatus {
  PENDING = 'pending',
  CURRENT = 'current',
  ACCEPTED = 'accepted',
  QUERIED = 'queried',
  AUTO = 'auto',
}

export enum RequestActivityKind {
  SENT = 'sent',
  RAISED = 'raised',
  ACCEPTED = 'accepted',
  QUERIED = 'queried',
  APPROVED = 'approved',
  DECLINED = 'declined',
  WITHDRAWN = 'withdrawn',
  RESENT = 'resent',
  NUDGED = 'nudged',
  ISSUED = 'issued',
  AUTO_MARKED = 'auto_marked',
  SIGNED = 'signed',
}

export const DECLINE_REASONS = [
  'Missing information',
  'Incorrect details',
  'Missing or unclear evidence',
  'Not eligible',
  'Other',
] as const;

export const OPEN_STATUSES: RequestStatus[] = [
  RequestStatus.AWAITING_EMPLOYEE,
  RequestStatus.IN_REVIEW,
  RequestStatus.AWAITING_SIGNATURES,
  RequestStatus.QUERIED,
];
