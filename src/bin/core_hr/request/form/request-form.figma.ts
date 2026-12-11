import {
  REQUEST_TYPE_LABELS,
  RequestType,
} from '../../../generic/setting/request-management/enum/request-management.enum';
import {
  AmendmentChangeType,
  CancelHireReason,
  ChangeOfAddressDetailsDto,
  EmploymentAgreementAmendmentDetailsDto,
  EmploymentLetterRequestDetailsDto,
  EmploymentLetterType,
  ExtensionLength,
  NoticePeriod,
  PayrollPaymentMethod,
  PerformanceRating,
  ProbationConfirmationLetterDetailsDto,
  ProbationExtensionLength,
  QueryNature,
  ReimbursementCategory,
  ReimbursementDetailsDto,
  RenewalTerms,
  RightToWorkDetailsDto,
  RightToWorkDocumentType,
  StaffDataField,
  TerminationReason,
  TypeOfMove,
} from '../dto/forms';
import {
  RequestFormDefinition,
  RequestFormDtoClass,
  RequestFormFieldDefinition,
} from './request-form.types';

const EMPLOYEE_CONTEXT = [
  'employeeName',
  'employeeId',
  'department',
  'jobTitle',
  'lineManagerId',
];

const STAFF_DATA_UPDATE_CONTEXT = ['employeeId', 'department'];

const textField = (
  key: string,
  label: string,
  required = true,
): RequestFormFieldDefinition => ({
  key,
  label,
  type: 'text',
  required,
  maxLength: 2000,
  placeholder: `Enter ${label.toLowerCase()}`,
});

// Long text is the only optional kind of field.
const textareaField = (
  key: string,
  label: string,
  required = false,
): RequestFormFieldDefinition => ({
  key,
  label,
  type: 'textarea',
  required,
  maxLength: 2000,
  placeholder: `Enter ${label.toLowerCase()}`,
});

const dateField = (
  key: string,
  label: string,
): RequestFormFieldDefinition => ({
  key,
  label,
  type: 'date',
  required: true,
  placeholder: `Select ${label.toLowerCase()}`,
});

const numberField = (
  key: string,
  label: string,
): RequestFormFieldDefinition => ({
  key,
  label,
  type: 'number',
  required: true,
  placeholder: `Enter ${label.toLowerCase()}`,
});

const dropdownField = (
  key: string,
  label: string,
  options: Record<string, string>,
): RequestFormFieldDefinition => ({
  key,
  label,
  type: 'dropdown',
  required: true,
  options: Object.values(options),
  placeholder: `Select ${label.toLowerCase()}`,
});

const attachment = (key: string, label: string, required = false) => [
  { key, label, required },
];

const definition = (
  requestType: RequestType,
  employeeContext: string[],
  data: Omit<RequestFormDefinition, 'requestType' | 'label' | 'employeeContext'>,
): RequestFormDefinition => ({
  requestType,
  label: REQUEST_TYPE_LABELS[requestType],
  employeeContext,
  ...data,
});

export const FIGMA_FORM_DEFINITIONS: Record<
  RequestType,
  RequestFormDefinition
> = {
  [RequestType.EMPLOYEE_TERMINATION]: definition(
    RequestType.EMPLOYEE_TERMINATION,
    EMPLOYEE_CONTEXT,
    {
      category: 'general',
      restricted: true,
      direction: 'outgoing',
      attachments: attachment('terminationLetter', 'Termination letter', true),
      primaryActionLabel: 'Submit termination request',
      fields: [
        dropdownField('reason', 'Reason', TerminationReason),
        dateField('lastWorkingDay', 'Last working day'),
        dropdownField('noticePeriod', 'Notice period', NoticePeriod),
        textField('finalSettlement', 'Final settlement'),
        textareaField('background', 'Background'),
      ],
    },
  ),
  [RequestType.CANCEL_HIRE_BEFORE_START_DATE]: definition(
    RequestType.CANCEL_HIRE_BEFORE_START_DATE,
    EMPLOYEE_CONTEXT,
    {
      category: 'onboarding',
      restricted: true,
      direction: 'outgoing',
      attachments: attachment('offerWithdrawal', 'Offer withdrawal confirmation'),
      primaryActionLabel: 'Submit cancellation',
      fields: [
        dateField('agreedStartDate', 'Agreed start date'),
        dropdownField('reason', 'Reason', CancelHireReason),
        textareaField('background', 'Background'),
      ],
    },
  ),
  [RequestType.CONFIRMATION_REQUEST]: definition(
    RequestType.CONFIRMATION_REQUEST,
    EMPLOYEE_CONTEXT,
    {
      category: 'employee_lifecycle',
      restricted: false,
      direction: 'self_service',
      attachments: [],
      primaryActionLabel: 'Submit confirmation request',
      fields: [
        textareaField('location', 'Location', true),
      ],
    },
  ),
  [RequestType.PROBATION_CONFIRMATION_LETTER]: definition(
    RequestType.PROBATION_CONFIRMATION_LETTER,
    EMPLOYEE_CONTEXT,
    {
      category: 'employee_lifecycle',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('probationReview', 'Probation review document', true),
      primaryActionLabel: 'Submit confirmation letter',
      fields: [
        dateField('probationEnded', 'Probation ended'),
        dateField('confirmedFrom', 'Confirmed from'),
        dropdownField('performanceRating', 'Performance rating', PerformanceRating),
        textareaField('lineManagerSummary', "Line manager's summary"),
      ],
    },
  ),
  [RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT]: definition(
    RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT,
    EMPLOYEE_CONTEXT,
    {
      category: 'contract',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('amendmentDocument', 'Amendment document'),
      primaryActionLabel: 'Submit amendment',
      fields: [
        dropdownField('whatsChanging', "What's changing", AmendmentChangeType),
        textField('currentValue', 'Current value'),
        textField('newValue', 'New value'),
        dateField('effectiveFrom', 'Effective from'),
        textareaField('reasonForChange', 'Reason for this change'),
      ],
    },
  ),
  [RequestType.EMPLOYMENT_AGREEMENT_EXTENSION]: definition(
    RequestType.EMPLOYMENT_AGREEMENT_EXTENSION,
    EMPLOYEE_CONTEXT,
    {
      category: 'contract',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('extensionAgreement', 'Extension agreement'),
      primaryActionLabel: 'Submit extension',
      fields: [
        dateField('currentAgreementEnds', 'Current agreement ends'),
        dropdownField('extendByMonths', 'Extend by', ExtensionLength),
        dateField('newEndDate', 'New end date'),
        textareaField('reasonForExtension', 'Reason for extension'),
      ],
    },
  ),
  [RequestType.EMPLOYMENT_AGREEMENT_RENEWAL]: definition(
    RequestType.EMPLOYMENT_AGREEMENT_RENEWAL,
    EMPLOYEE_CONTEXT,
    {
      category: 'contract',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('renewalAgreement', 'Renewal agreement'),
      primaryActionLabel: 'Submit renewal',
      fields: [
        dateField('currentAgreementEnds', 'Current agreement ends'),
        dateField('newStartDate', 'New start date'),
        dateField('newEndDate', 'New end date'),
        dropdownField('termsChanging', 'Terms changing', RenewalTerms),
        textareaField('reasonForRenewal', 'Reason for renewal'),
      ],
    },
  ),
  [RequestType.EMPLOYEE_MOBILITY]: definition(
    RequestType.EMPLOYEE_MOBILITY,
    EMPLOYEE_CONTEXT,
    {
      category: 'general',
      restricted: false,
      direction: 'outgoing',
      attachments: [],
      primaryActionLabel: 'Submit mobility request',
      fields: [
        dropdownField('typeOfMove', 'Type of move', TypeOfMove),
        textField('newJobTitle', 'New job title'),
        textField('newDepartment', 'New department'),
        textField('newLineManager', 'New line manager'),
        dateField('effectiveFrom', 'Effective from'),
        textareaField('justification', 'Justification'),
      ],
    },
  ),
  [RequestType.PROBATION_EXTENSION]: definition(
    RequestType.PROBATION_EXTENSION,
    EMPLOYEE_CONTEXT,
    {
      category: 'employee_lifecycle',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('probationReview', 'Probation review document', true),
      primaryActionLabel: 'Submit extension',
      fields: [
        dateField('currentProbationEnds', 'Current probation ends'),
        dropdownField('extendByMonths', 'Extend by', ProbationExtensionLength),
        dateField('newEndDate', 'New end date'),
        textareaField('reasonForExtension', 'Reason for extension'),
      ],
    },
  ),
  [RequestType.STAFF_DATA_UPDATE]: definition(
    RequestType.STAFF_DATA_UPDATE,
    STAFF_DATA_UPDATE_CONTEXT,
    {
      category: 'employee_data',
      restricted: false,
      direction: 'self_service',
      attachments: attachment('supportingDocument', 'Supporting document', true),
      primaryActionLabel: 'Submit update',
      fields: [
        dropdownField('fieldToUpdate', 'Field to update', StaffDataField),
        textField('currentValue', 'Current value'),
        textField('newValue', 'New value'),
        dateField('effectiveFrom', 'Effective from'),
        textareaField('noteFromEmployee', 'Note from employee'),
      ],
    },
  ),
  [RequestType.CHANGE_OF_ADDRESS]: definition(
    RequestType.CHANGE_OF_ADDRESS,
    EMPLOYEE_CONTEXT,
    {
      category: 'employee_data',
      restricted: false,
      direction: 'self_service',
      attachments: attachment('proofOfAddress', 'Proof of address', true),
      primaryActionLabel: 'Submit address change',
      fields: [
        textField('newAddress', 'New address'),
        textField('city', 'City'),
        textField('state', 'State'),
        dateField('effectiveFrom', 'Effective from'),
        textareaField('noteFromEmployee', 'Note from employee'),
      ],
    },
  ),
  [RequestType.REIMBURSEMENT]: definition(
    RequestType.REIMBURSEMENT,
    EMPLOYEE_CONTEXT,
    {
      category: 'finance',
      restricted: false,
      direction: 'self_service',
      attachments: attachment('receipt', 'Receipt', true),
      primaryActionLabel: 'Submit reimbursement',
      fields: [
        dropdownField('category', 'Category', ReimbursementCategory),
        numberField('amount', 'Amount'),
        dateField('dateIncurred', 'Date incurred'),
        dropdownField('payWith', 'Pay with', PayrollPaymentMethod),
        textareaField('purpose', 'What this was for'),
      ],
    },
  ),
  [RequestType.EMPLOYMENT_LETTER_REQUEST]: definition(
    RequestType.EMPLOYMENT_LETTER_REQUEST,
    EMPLOYEE_CONTEXT,
    {
      category: 'documents',
      restricted: false,
      direction: 'self_service',
      attachments: [],
      primaryActionLabel: 'Request letter',
      fields: [
        dropdownField('letterType', 'Letter type', EmploymentLetterType),
        textField('addressedTo', 'Addressed to'),
        textField('purpose', 'Purpose'),
        dateField('neededBy', 'Needed by'),
        textareaField('noteFromEmployee', 'Note from employee'),
      ],
    },
  ),
  [RequestType.RIGHT_TO_WORK]: definition(
    RequestType.RIGHT_TO_WORK,
    EMPLOYEE_CONTEXT,
    {
      category: 'compliance',
      restricted: false,
      direction: 'incoming',
      attachments: attachment('rightToWorkDocument', 'Right to work document', true),
      primaryActionLabel: 'Submit document',
      fields: [
        dropdownField('documentType', 'Document type', RightToWorkDocumentType),
        textField('documentNumber', 'Document number'),
        dateField('issuedOn', 'Issued on'),
        dateField('expiresOn', 'Expires'),
        textareaField('noteFromEmployee', 'Note from employee'),
      ],
    },
  ),
  [RequestType.PERFORMANCE_IMPROVEMENT_PLAN]: definition(
    RequestType.PERFORMANCE_IMPROVEMENT_PLAN,
    EMPLOYEE_CONTEXT,
    {
      category: 'performance',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('improvementPlanDocument', 'Improvement plan document', true),
      primaryActionLabel: 'Submit improvement plan',
      fields: [
        textField('areaOfConcern', 'Area of concern'),
        textField('objectives', 'Objectives'),
        textField('supportProvided', 'Support provided'),
        dateField('reviewDate', 'Review date'),
        textareaField('background', 'Background'),
      ],
    },
  ),
  [RequestType.QUERY_REQUEST]: definition(
    RequestType.QUERY_REQUEST,
    EMPLOYEE_CONTEXT,
    {
      category: 'employee_relations',
      restricted: false,
      direction: 'outgoing',
      attachments: attachment('supportingDocument', 'Supporting document', true),
      primaryActionLabel: 'Send query',
      fields: [
        dropdownField('natureOfQuery', 'Nature of query', QueryNature),
        dateField('incidentDate', 'Incident date'),
        dateField('responseDue', 'Response due'),
        textareaField('queryDetails', 'Details of the query', true),
      ],
    },
  ),
};

export const FIGMA_FORM_DTO_CLASSES: Partial<
  Record<RequestType, RequestFormDtoClass>
> = {
  [RequestType.PROBATION_CONFIRMATION_LETTER]:
    ProbationConfirmationLetterDetailsDto,
  [RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT]:
    EmploymentAgreementAmendmentDetailsDto,
  [RequestType.CHANGE_OF_ADDRESS]: ChangeOfAddressDetailsDto,
  [RequestType.REIMBURSEMENT]: ReimbursementDetailsDto,
  [RequestType.EMPLOYMENT_LETTER_REQUEST]: EmploymentLetterRequestDetailsDto,
  [RequestType.RIGHT_TO_WORK]: RightToWorkDetailsDto,
};
