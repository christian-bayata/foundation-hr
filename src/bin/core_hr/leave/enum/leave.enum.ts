export enum LeaveRequestStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
}

export enum LeaveRequestViewStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  DENIED = 'denied',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum LeaveRequestAction {
  APPROVE = 'approve',
  REJECT = 'reject',
}

export const LEAVE_REQUEST_STATUSES: LeaveRequestStatus[] = Object.values(
  LeaveRequestStatus,
);

export const LEAVE_REQUEST_VIEW_STATUSES: LeaveRequestViewStatus[] =
  Object.values(LeaveRequestViewStatus);
