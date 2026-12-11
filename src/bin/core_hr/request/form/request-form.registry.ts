import {
  REQUEST_TYPES,
  REQUEST_TYPE_LABELS,
  RequestType,
} from '../../../generic/setting/request-management/enum/request-management.enum';
import {
  CancelHireBeforeStartDateDetailsDto,
  ConfirmationRequestDetailsDto,
  EmployeeMobilityDetailsDto,
  EmployeeTerminationDetailsDto,
  EmploymentAgreementExtensionDetailsDto,
  EmploymentAgreementRenewalDetailsDto,
  PerformanceImprovementPlanDetailsDto,
  ProbationExtensionDetailsDto,
  QueryRequestDetailsDto,
  StaffDataUpdateDetailsDto,
  TerminationType,
} from '../dto/forms';
import {
  RequestFormDefinition,
  RequestFormDtoClass,
} from './request-form.types';
import {
  FIGMA_FORM_DEFINITIONS,
  FIGMA_FORM_DTO_CLASSES,
} from './request-form.figma';

const EMPLOYEE_CONTEXT = [
  'employeeName',
  'employeeId',
  'department',
  'jobTitle',
  'lineManagerId',
];

const LEGACY_FORM_DEFINITIONS: Partial<
  Record<RequestType, RequestFormDefinition>
> = {
  [RequestType.EMPLOYEE_TERMINATION]: {
    requestType: RequestType.EMPLOYEE_TERMINATION,
    label: REQUEST_TYPE_LABELS[RequestType.EMPLOYEE_TERMINATION],
    employeeContext: EMPLOYEE_CONTEXT,
    fields: [
      {
        key: 'terminationDate',
        label: 'Termination date',
        type: 'date',
        required: true,
        placeholder: 'Select termination date',
      },
      {
        key: 'terminationType',
        label: 'Type of termination',
        type: 'dropdown',
        required: true,
        options: Object.values(TerminationType),
        placeholder: 'Select type of termination',
      },
      {
        key: 'reasonForTermination',
        label: 'Reason for termination',
        type: 'textarea',
        required: true,
        maxLength: 2000,
        placeholder: 'Enter reason for termination',
      },
      {
        key: 'exitInterviewDate',
        label: 'Exit interview date',
        type: 'date',
        required: false,
        placeholder: 'Select exit interview date',
      },
    ],
  },
  [RequestType.CONFIRMATION_REQUEST]: {
    requestType: RequestType.CONFIRMATION_REQUEST,
    label: REQUEST_TYPE_LABELS[RequestType.CONFIRMATION_REQUEST],
    employeeContext: EMPLOYEE_CONTEXT,
    fields: [
      {
        key: 'location',
        label: 'Location',
        type: 'textarea',
        required: true,
        maxLength: 2000,
        placeholder: 'Enter location',
      },
    ],
  },
};

/** Raised through /requests/add by offboarding, with fixed details. */
export const LEGACY_FORM_TYPES = Object.keys(
  LEGACY_FORM_DEFINITIONS,
) as RequestType[];

const FORM_DEFINITIONS: Record<RequestType, RequestFormDefinition> =
  Object.fromEntries(
    REQUEST_TYPES.map((requestType) => {
      const legacy = LEGACY_FORM_DEFINITIONS[requestType];
      const figma = FIGMA_FORM_DEFINITIONS[requestType];

      return [
        requestType,
        legacy
          ? { ...figma, fields: legacy.fields, extendedFields: figma.fields }
          : figma,
      ];
    }),
  ) as Record<RequestType, RequestFormDefinition>;

const FORM_DTO_CLASSES: Record<RequestType, RequestFormDtoClass> = {
  [RequestType.EMPLOYEE_TERMINATION]: EmployeeTerminationDetailsDto,
  [RequestType.CANCEL_HIRE_BEFORE_START_DATE]:
    CancelHireBeforeStartDateDetailsDto,
  [RequestType.CONFIRMATION_REQUEST]: ConfirmationRequestDetailsDto,
  [RequestType.EMPLOYMENT_AGREEMENT_EXTENSION]:
    EmploymentAgreementExtensionDetailsDto,
  [RequestType.EMPLOYMENT_AGREEMENT_RENEWAL]:
    EmploymentAgreementRenewalDetailsDto,
  [RequestType.EMPLOYEE_MOBILITY]: EmployeeMobilityDetailsDto,
  [RequestType.PROBATION_EXTENSION]: ProbationExtensionDetailsDto,
  [RequestType.STAFF_DATA_UPDATE]: StaffDataUpdateDetailsDto,
  [RequestType.PERFORMANCE_IMPROVEMENT_PLAN]:
    PerformanceImprovementPlanDetailsDto,
  [RequestType.QUERY_REQUEST]: QueryRequestDetailsDto,
  ...FIGMA_FORM_DTO_CLASSES,
} as Record<RequestType, RequestFormDtoClass>;

export const getRequestFormDefinition = (
  requestType: RequestType,
): RequestFormDefinition => FORM_DEFINITIONS[requestType];

export const getRequestFormDtoClass = (
  requestType: RequestType,
): RequestFormDtoClass => FORM_DTO_CLASSES[requestType];

export const getRequestFormDefinitions = (): RequestFormDefinition[] =>
  Object.values(FORM_DEFINITIONS);

const REQUIRED_FIELD_SETS: Record<RequestType, string[][]> = Object.fromEntries(
  REQUEST_TYPES.map((requestType) => {
    const sets = [
      LEGACY_FORM_DEFINITIONS[requestType],
      FIGMA_FORM_DEFINITIONS[requestType],
    ]
      .filter((definition): definition is RequestFormDefinition => !!definition)
      .map((definition) =>
        definition.fields
          .filter((field) => field.required)
          .map((field) => field.key),
      );

    const unique = sets.filter(
      (fields, index) =>
        sets.findIndex((other) => other.join('|') === fields.join('|')) ===
        index,
    );

    return [requestType, unique];
  }),
) as Record<RequestType, string[][]>;

export const hasRequestDetails = (
  requestType: RequestType,
  details: Record<string, unknown>,
): boolean =>
  REQUIRED_FIELD_SETS[requestType].some((fields) =>
    fields.every(
      (field) =>
        details[field] !== undefined &&
        details[field] !== null &&
        details[field] !== '',
    ),
  );
