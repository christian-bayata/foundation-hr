import { SystemRole } from '../../../auth/enum/role.enum';

export enum RequestType {
  EMPLOYEE_TERMINATION = 'employee_termination',
  CANCEL_HIRE_BEFORE_START_DATE = 'cancel_hire_before_start_date',
  CONFIRMATION_REQUEST = 'confirmation_request',
  PROBATION_CONFIRMATION_LETTER = 'probation_confirmation_letter',
  EMPLOYMENT_AGREEMENT_AMENDMENT = 'employment_agreement_amendment',
  EMPLOYMENT_AGREEMENT_EXTENSION = 'employment_agreement_extension',
  EMPLOYMENT_AGREEMENT_RENEWAL = 'employment_agreement_renewal',
  EMPLOYEE_MOBILITY = 'employee_mobility',
  PROBATION_EXTENSION = 'probation_extension',
  STAFF_DATA_UPDATE = 'staff_data_update',
  CHANGE_OF_ADDRESS = 'change_of_address',
  REIMBURSEMENT = 'reimbursement',
  EMPLOYMENT_LETTER_REQUEST = 'employment_letter_request',
  RIGHT_TO_WORK = 'right_to_work',
  PERFORMANCE_IMPROVEMENT_PLAN = 'performance_improvement_plan',
  QUERY_REQUEST = 'query_request',
}

export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  [RequestType.EMPLOYEE_TERMINATION]: 'Employee termination',
  [RequestType.CANCEL_HIRE_BEFORE_START_DATE]: 'Cancel hire before start date',
  [RequestType.CONFIRMATION_REQUEST]: 'Confirmation request',
  [RequestType.PROBATION_CONFIRMATION_LETTER]:
    'Probation confirmation letter',
  [RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT]:
    'Employment agreement amendment',
  [RequestType.EMPLOYMENT_AGREEMENT_EXTENSION]:
    'Employment agreement extension',
  [RequestType.EMPLOYMENT_AGREEMENT_RENEWAL]:
    'Employment agreement renewal',
  [RequestType.EMPLOYEE_MOBILITY]: 'Employee mobility',
  [RequestType.PROBATION_EXTENSION]: 'Probation extension',
  [RequestType.STAFF_DATA_UPDATE]: 'Staff data update',
  [RequestType.CHANGE_OF_ADDRESS]: 'Change of address',
  [RequestType.REIMBURSEMENT]: 'Reimbursement',
  [RequestType.EMPLOYMENT_LETTER_REQUEST]: 'Employment letter request',
  [RequestType.RIGHT_TO_WORK]: 'Right to work',
  [RequestType.PERFORMANCE_IMPROVEMENT_PLAN]:
    'Performance improvement plan',
  [RequestType.QUERY_REQUEST]: 'Query request',
};

export const REQUEST_TYPES: RequestType[] = Object.values(RequestType);

export enum ApproverRole {
  LINE_MANAGER = 'line_manager',
  HEAD_OF_DEPARTMENT = 'head_of_department',
  HR = 'hr',
  FINANCE = 'finance',
  IT = 'it',
}

export enum RequestTypeDirection {
  TO_EMPLOYEE = 'to_employee',
  FROM_EMPLOYEE = 'from_employee',
}

export enum RequestCustomFieldType {
  TEXT = 'text',
  TEXTAREA = 'textarea',
  DROPDOWN = 'dropdown',
  DATE = 'date',
  NUMBER = 'number',
}

export enum DocumentSignatureRequirement {
  EMPLOYEE_AND_LINE_MANAGER = 'employee_and_line_manager',
  EMPLOYEE_ONLY = 'employee_only',
  HR_ADMIN_ONLY = 'hr_admin_only',
  NONE = 'none',
  EMPLOYEE_AND_MANAGER = 'employee_and_manager',
  EMPLOYEE = 'employee',
  HR_ADMIN = 'hr_admin',
}

export enum WhoMayRaiseOption {
  HR_ADMIN_ONLY = 'hr_admin_only',
  HR_ADMIN_AND_MANAGER = 'hr_admin_and_manager',
  ANY_EMPLOYEE = 'any_employee',
}

export const WHO_MAY_RAISE_ROLES: Record<WhoMayRaiseOption, SystemRole[]> = {
  [WhoMayRaiseOption.HR_ADMIN_ONLY]: [SystemRole.HR_ADMIN],
  [WhoMayRaiseOption.HR_ADMIN_AND_MANAGER]: [
    SystemRole.HR_ADMIN,
    SystemRole.DEPT_MANAGER,
  ],
  [WhoMayRaiseOption.ANY_EMPLOYEE]: [SystemRole.EMPLOYEE],
};
