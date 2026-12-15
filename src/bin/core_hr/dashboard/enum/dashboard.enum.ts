export enum DashboardMetricKey {
  TOTAL_EMPLOYEES = 'total_employees',
  LEAVE = 'leave',
  NEW_HIRES = 'new_hires',
  EXITS = 'exits',
}

export enum DashboardActivityType {
  EMPLOYEE_ADDED = 'employee_added',
  ONBOARDING_STEP_COMPLETED = 'onboarding_step_completed',
  ONBOARDING_NUDGED = 'onboarding_nudged',
  ONBOARDING_CANCELLED = 'onboarding_cancelled',
  LEAVE_REQUESTED = 'leave_requested',
  LEAVE_REVIEWED = 'leave_reviewed',
  EXIT_REQUESTED = 'exit_requested',
  EXIT_UPDATED = 'exit_updated',
  EXIT_NUDGED = 'exit_nudged',
  EXIT_COMPLETED = 'exit_completed',
  ROLE_CHANGE = 'role_change',
  PROMOTION = 'promotion',
  SALARY_CHANGE = 'salary_change',
  REQUEST_SUBMITTED = 'request_submitted',
  REQUEST_STEP_UPDATED = 'request_step_updated',
  REQUEST_APPROVED = 'request_approved',
  REQUEST_REJECTED = 'request_rejected',
  REQUEST_CANCELLED = 'request_cancelled',
  REQUEST_NUDGED = 'request_nudged',
}

export enum DashboardDistributionDimension {
  DEPARTMENT = 'department',
  STATUS = 'status',
  EMPLOYMENT_TYPE = 'employment_type',
  JOB_TYPE = 'job_type',
  WORK_MODE = 'work_mode',
  LOCATION = 'location',
}

export enum DashboardInterval {
  SEVEN_DAYS = '7_days',
  THIRTY_DAYS = '30_days',
  TWELVE_MONTHS = '12_months',
}
