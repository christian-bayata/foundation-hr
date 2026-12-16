import type {
  EmployeeProfileSettings,
  ExitChecklistItem,
  LeaveEntitlementSettings,
  LeaveManagementSettings,
  OffboardingDocumentsSettings,
  OffboardingSettings,
  OnboardingDocument,
  OnboardingSettings,
  Organization,
} from '../../../core_hr/organization/entity/organization.schema';
import {
  DocumentFormat,
  DueDate,
  EmploymentType,
} from '../employee-profiles/enum/employee-profile.enum';
import { ApprovalDeadline } from '../leave-management/enum/leave-management.enum';
import { DataRetentionPeriod } from '../offboarding/enum/offboarding.enum';

export const DEFAULT_DEPARTMENT_NAMES = [
  'Human Resources',
  'Finance',
  'Administration',
  'Operations',
  'Sales',
  'Marketing',
  'Information Technology',
  'Customer Service',
];

export const DEFAULT_JOB_TITLE_NAMES = [
  'Chief Executive Officer',
  'Managing Director',
  'HR Manager',
  'HR Officer',
  'Finance Manager',
  'Accountant',
  'Operations Manager',
  'Administrative Officer',
  'Sales Executive',
  'Marketing Officer',
  'IT Support Officer',
  'Customer Service Representative',
  'Office Assistant',
  'Driver',
  'Intern',
];

export const ALL_DOCUMENT_FORMATS: DocumentFormat[] = [
  DocumentFormat.PDF,
  DocumentFormat.DOC,
  DocumentFormat.DOCX,
  DocumentFormat.TXT,
  DocumentFormat.XLS,
  DocumentFormat.XLSX,
  DocumentFormat.CSV,
  DocumentFormat.ODS,
  DocumentFormat.PPT,
  DocumentFormat.PPTX,
  DocumentFormat.ODP,
  DocumentFormat.JPG,
  DocumentFormat.JPEG,
  DocumentFormat.PNG,
  DocumentFormat.TIFF,
  DocumentFormat.TIF,
  DocumentFormat.GIF,
  DocumentFormat.MP3,
  DocumentFormat.WAV,
  DocumentFormat.MP4,
  DocumentFormat.AVI,
  DocumentFormat.MOV,
];

export const ALL_EMPLOYMENT_TYPES: EmploymentType[] = [
  EmploymentType.FULL_TIME,
  EmploymentType.PART_TIME,
  EmploymentType.CONTRACT,
  EmploymentType.INTERN,
];

export function defaultWelcomeMessage(organizationName: string): string {
  return `Hi, welcome to ${organizationName}! We're glad to have you on the team. Your onboarding tasks are ready on Foundation HR. If you need anything, reach out to HR.`;
}

const document = (
  id: string,
  label: string,
  optional = true,
): OnboardingDocument => ({ id, label, selected: true, optional });

const option = (id: string, label: string) => ({ id, label });

const checklistItem = (
  id: string,
  label: string,
  description: string,
): ExitChecklistItem => ({ id, label, description, selected: true });

function onboarding(organizationName: string): OnboardingSettings {
  return {
    welcomeMessageEnabled: true,
    welcomeMessage: defaultWelcomeMessage(organizationName),
    defaultDurationEnabled: true,
    defaultDuration: DueDate.FOUR_DAYS_AFTER_JOINING,
    personalIdentificationDocuments: [
      document('national_id_card', 'National ID card', false),
      document('international_passport', 'International passport'),
    ],
    educationalProfessionalCerts: [
      document('degree_certificate', 'Degree certificate'),
      document('nysc_discharge_certificate', 'NYSC discharge certificate'),
      document('professional_certification', 'Professional certification'),
    ],
    medicalHealthRecords: [
      document('pre_employment_medical_report', 'Pre-employment medical report'),
    ],
    employerIssuedDocuments: [],
  };
}

function leaveManagement(): LeaveManagementSettings {
  return {
    leaveCategories: [
      option('annual_leave', 'Annual leave'),
      option('casual_leave', 'Casual leave'),
      option('sick_leave', 'Sick leave'),
      option('family_leave', 'Family leave'),
      option('study_leave', 'Study leave'),
      option('paternity_leave', 'Paternity leave'),
      option('maternity_leave', 'Maternity leave'),
    ],
    allowCarryover: false,
    autoApprovalEnabled: false,
    approvalDeadline: ApprovalDeadline.FOUR_DAYS_AFTER_REQUESTED,
    holidaysCountAsLeave: true,
    maxCarryOverLimit: null,
    leaveExpiry: null,
    autoApprovedLeaveTypes: [],
  };
}

function leaveEntitlement(): LeaveEntitlementSettings {
  return {
    allocationMethod: null,
    employmentTypes: [...ALL_EMPLOYMENT_TYPES],
    employmentTypesConfigured: true,
    restrictedPeriods: [],
    leaveBalance: 15,
  };
}

function offboarding(): OffboardingSettings {
  return {
    offboardingTypes: [
      option('termination', 'Termination'),
      option('resignation', 'Resignation'),
      option('retirement', 'Retirement'),
      option('layoff', 'Layoff'),
      option('end_of_contract', 'End of contract'),
      option('redundancy', 'Redundancy'),
      option('death_of_employee', 'Death of employee'),
      option('constructive_dismissal', 'Constructive dismissal'),
    ],
    exitReasons: [
      option('termination', 'Termination'),
      option('career_advancement', 'Career advancement'),
      option('relocation', 'Relocation'),
      option('work_life_balance', 'Work-life balance'),
      option('medical_health_reasons', 'Medical/health reasons'),
      option('retirement', 'Retirement'),
      option('family_commitments', 'Family commitments'),
      option('educational_advancement', 'Educational advancement'),
      option('lack_of_growth_opportunities', 'Lack of growth opportunities'),
      option('job_dissatisfaction', 'Job dissatisfaction'),
      option('unfair_treatment', 'Unfair treatment'),
      option('low_compensation', 'Low compensation'),
      option('inadequate_leadership', 'Inadequate leadership'),
      option('others', 'Others'),
    ],
    exitChecklist: [
      checklistItem(
        'asset_return',
        'Asset return',
        'Return of laptop, ID badges, phone, etc.',
      ),
      checklistItem(
        'knowledge_transfer',
        'Knowledge transfer',
        'Hand over documents and platform access',
      ),
      checklistItem(
        'exit_interview',
        'Exit interview',
        'Schedule the exit interview before the last working day',
      ),
      checklistItem(
        'finance_clearance',
        'Clearance from Finance',
        'Finance makes final payroll adjustments',
      ),
    ],
  };
}

function offboardingDocuments(): OffboardingDocumentsSettings {
  return {
    employerExitDocuments: [],
    complianceChecklist: [
      checklistItem(
        'nda_reminder',
        'NDA reminder',
        'I understand my obligations under the non-disclosure agreements I signed',
      ),
      checklistItem(
        'data_privacy_acknowledgment',
        'Data privacy acknowledgment',
        "I understand my obligations under the company's data privacy policies",
      ),
      checklistItem(
        'company_information_returned',
        'Company information returned',
        'I have returned or deleted all company files, data and login details in my possession',
      ),
    ],
    internalVerifications: [
      checklistItem(
        'system_access_revoked',
        'System access revoked',
        'IT confirms all system and email access has been removed',
      ),
      checklistItem(
        'final_pay_settled',
        'Final pay settled',
        'Finance confirms final salary and any deductions are processed',
      ),
      checklistItem(
        'company_assets_received',
        'Company assets received',
        'Admin confirms all company assets have been returned',
      ),
    ],
    dataRetentionPeriod: DataRetentionPeriod.THREE_YEARS,
  };
}

function employeeProfiles(): EmployeeProfileSettings {
  return {
    useEmployeeIdGenerator: true,
    documentFormats: [...ALL_DOCUMENT_FORMATS],
    employmentTypes: [...ALL_EMPLOYMENT_TYPES],
  };
}

/**
 * The settings a new organization starts with. Saved on the organization when
 * it is created and never applied again, so whatever an admin edits or deletes
 * stays that way.
 */
export function buildDefaultOrganizationSettings(
  organizationName: string,
): Pick<
  Organization,
  | 'employeeProfiles'
  | 'onboarding'
  | 'leaveManagement'
  | 'leaveEntitlement'
  | 'offboarding'
  | 'offboardingDocuments'
> {
  return {
    employeeProfiles: employeeProfiles(),
    onboarding: onboarding(organizationName),
    leaveManagement: leaveManagement(),
    leaveEntitlement: leaveEntitlement(),
    offboarding: offboarding(),
    offboardingDocuments: offboardingDocuments(),
  };
}
