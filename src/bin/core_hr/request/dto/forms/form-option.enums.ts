export enum TerminationType {
  TERMINATION = 'termination',
  RESIGNATION = 'resignation',
  RETIREMENT = 'retirement',
  LAYOFF = 'layoff',
  END_OF_CONTRACT = 'end_of_contract',
  REDUNDANCY = 'redundancy',
  DEATH_OF_EMPLOYEE = 'death_of_employee',
}

export enum AmendmentChangeType {
  SALARY = 'Salary',
  JOB_TITLE = 'Job title',
  BENEFITS = 'Benefits',
  WORKING_HOURS = 'Working hours',
}

export enum PerformanceRating {
  EXCEEDS_EXPECTATIONS = 'Exceeds expectations',
  MEETS_EXPECTATIONS = 'Meets expectations',
  BELOW_EXPECTATIONS = 'Below expectations',
}

export enum TypeOfMove {
  PROMOTION = 'Promotion',
  TRANSFER = 'Transfer',
  REDEPLOYMENT = 'Redeployment',
}

export enum TerminationReason {
  PERFORMANCE = 'Performance',
  MISCONDUCT = 'Misconduct',
  REDUNDANCY = 'Redundancy',
  RESIGNATION = 'Resignation',
}

export enum CancelHireReason {
  ROLE_WITHDRAWN = 'Role withdrawn',
  FAILED_CHECKS = 'Failed checks',
  CANDIDATE_DECLINED = 'Candidate declined',
}

export enum QueryNature {
  ATTENDANCE = 'Attendance',
  CONDUCT = 'Conduct',
  PERFORMANCE = 'Performance',
  OTHER = 'Other',
}

export enum StaffDataField {
  BANK_ACCOUNT = 'Bank account',
  PHONE_NUMBER = 'Phone number',
  NEXT_OF_KIN = 'Next of kin',
  MARITAL_STATUS = 'Marital status',
}

export enum ReimbursementCategory {
  TRAVEL = 'Travel',
  MEALS = 'Meals',
  EQUIPMENT = 'Equipment',
  TRAINING = 'Training',
}

export enum PayrollPaymentMethod {
  NEXT_PAYROLL_RUN = 'Next payroll run',
  BANK_TRANSFER = 'Bank transfer',
}

export enum EmploymentLetterType {
  PROOF_OF_EMPLOYMENT = 'Proof of employment',
  SALARY_CONFIRMATION = 'Salary confirmation',
}

export enum RightToWorkDocumentType {
  WORK_PERMIT = 'Work permit',
  RESIDENCE_PERMIT = 'Residence permit',
  PASSPORT = 'Passport',
}

export enum ExtensionLength {
  MONTHS_3 = '3 months',
  MONTHS_6 = '6 months',
  MONTHS_12 = '12 months',
  MONTHS_24 = '24 months',
}

export enum ProbationExtensionLength {
  MONTH_1 = '1 month',
  MONTHS_2 = '2 months',
  MONTHS_3 = '3 months',
}

export enum NoticePeriod {
  IMMEDIATE = 'Immediate',
  WEEKS_2 = '2 weeks',
  MONTH_1 = '1 month',
  MONTHS_3 = '3 months',
}

export enum RenewalTerms {
  NO_SAME_TERMS = 'No — same terms',
  YES_SEE_REASON = 'Yes — see reason',
}
