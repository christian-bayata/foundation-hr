import { describe, it, expect, beforeEach } from '@jest/globals';
import { AppException } from '../../../../common/response/app-exception';
import {
  REQUEST_TYPES,
  RequestType,
} from '../../../generic/setting/request-management/enum/request-management.enum';
import { TerminationType } from '../dto/forms';
import {
  getRequestFormDefinition,
  getRequestFormDtoClass,
} from './request-form.registry';
import { RequestFormValidatorService } from './request-form-validator.service';

const VALID_DETAILS: Record<RequestType, Record<string, unknown>> = {
  [RequestType.EMPLOYEE_TERMINATION]: {
    terminationDate: '2026-02-01',
    terminationType: TerminationType.RESIGNATION,
    reasonForTermination: 'Resignation',
  },
  [RequestType.CANCEL_HIRE_BEFORE_START_DATE]: {
    agreedStartDate: '2026-02-01',
    reason: 'Failed checks',
  },
  [RequestType.CONFIRMATION_REQUEST]: { location: 'Lagos' },
  [RequestType.PROBATION_CONFIRMATION_LETTER]: {
    probationEnded: '2026-03-01',
    confirmedFrom: '2026-03-02',
    performanceRating: 'Meets expectations',
  },
  [RequestType.EMPLOYMENT_AGREEMENT_AMENDMENT]: {
    whatsChanging: 'Job title',
    currentValue: 'Engineer',
    newValue: 'Senior Engineer',
    effectiveFrom: '2026-03-01',
  },
  [RequestType.EMPLOYMENT_AGREEMENT_EXTENSION]: {
    currentAgreementEnds: '2026-03-01',
    extendByMonths: '6 months',
    newEndDate: '2026-09-01',
  },
  [RequestType.EMPLOYMENT_AGREEMENT_RENEWAL]: {
    currentAgreementEnds: '2026-03-01',
    newStartDate: '2026-03-02',
    newEndDate: '2027-03-01',
    termsChanging: 'No — same terms',
  },
  [RequestType.CHANGE_OF_ADDRESS]: {
    newAddress: '12 New Street',
    city: 'Lagos',
    state: 'Lagos',
    effectiveFrom: '2026-03-01',
  },
  [RequestType.REIMBURSEMENT]: {
    category: 'Travel',
    amount: 10000,
    dateIncurred: '2026-02-01',
    payWith: 'Bank transfer',
  },
  [RequestType.EMPLOYMENT_LETTER_REQUEST]: {
    letterType: 'Proof of employment',
    addressedTo: 'Landlord',
    purpose: 'Tenancy',
    neededBy: '2026-03-01',
  },
  [RequestType.RIGHT_TO_WORK]: {
    documentType: 'Passport',
    documentNumber: 'A1234567',
    issuedOn: '2025-01-01',
    expiresOn: '2030-01-01',
  },
  [RequestType.EMPLOYEE_MOBILITY]: {
    typeOfMove: 'Transfer',
    newJobTitle: 'Lead',
    newDepartment: 'Design',
    newLineManager: 'Ada Obi',
    effectiveFrom: '2026-03-01',
  },
  [RequestType.PROBATION_EXTENSION]: {
    currentProbationEnds: '2026-03-01',
    extendByMonths: '2 months',
    newEndDate: '2026-05-01',
  },
  [RequestType.STAFF_DATA_UPDATE]: {
    fieldToUpdate: 'Next of kin',
    currentValue: 'A',
    newValue: 'B',
    effectiveFrom: '2026-03-01',
  },
  [RequestType.PERFORMANCE_IMPROVEMENT_PLAN]: {
    areaOfConcern: 'Deadlines',
    objectives: 'Ship on time',
    supportProvided: 'Weekly check-ins',
    reviewDate: '2026-03-01',
  },
  [RequestType.QUERY_REQUEST]: {
    natureOfQuery: 'Conduct',
    incidentDate: '2026-02-01',
    responseDue: '2026-02-08',
    queryDetails: 'Details of the incident',
  },
};

describe('RequestFormValidatorService', () => {
  let service: RequestFormValidatorService;

  beforeEach(() => {
    service = new RequestFormValidatorService();
  });

  it('has a form definition and DTO for every request type', () => {
    for (const requestType of REQUEST_TYPES) {
      expect(getRequestFormDefinition(requestType)).toBeDefined();
      expect(getRequestFormDtoClass(requestType)).toBeDefined();
    }
  });

  it('exposes dropdown options as the strings to send back', () => {
    const mobility = getRequestFormDefinition(RequestType.EMPLOYEE_MOBILITY);

    expect(mobility.fields[0]).toMatchObject({
      type: 'dropdown',
      options: ['Promotion', 'Transfer', 'Redeployment'],
    });
  });

  it.each(REQUEST_TYPES)('accepts valid details for %s', (requestType) => {
    const result = service.validate(requestType, VALID_DETAILS[requestType]);

    expect(result).toEqual(VALID_DETAILS[requestType]);
  });

  it.each(REQUEST_TYPES)(
    'rejects missing required details for %s',
    (requestType) => {
      expect(() => service.validate(requestType, {})).toThrow(AppException);
    },
  );

  it('trims string values', () => {
    const result = service.validate(RequestType.EMPLOYEE_TERMINATION, {
      ...VALID_DETAILS[RequestType.EMPLOYEE_TERMINATION],
      reasonForTermination: '  Resignation  ',
    });

    expect(result.reasonForTermination).toBe('Resignation');
  });

  it('omits empty optional fields', () => {
    const result = service.validate(RequestType.EMPLOYEE_TERMINATION, {
      ...VALID_DETAILS[RequestType.EMPLOYEE_TERMINATION],
      exitInterviewDate: '',
    });

    expect(result).not.toHaveProperty('exitInterviewDate');
  });

  it('rejects an option that is not listed', () => {
    expect(() =>
      service.validate(RequestType.STAFF_DATA_UPDATE, {
        ...VALID_DETAILS[RequestType.STAFF_DATA_UPDATE],
        fieldToUpdate: 'Email',
      }),
    ).toThrow('Request details are invalid');
  });

  it('rejects unknown detail fields', () => {
    expect(() =>
      service.validate(RequestType.EMPLOYEE_TERMINATION, {
        ...VALID_DETAILS[RequestType.EMPLOYEE_TERMINATION],
        unexpected: 'value',
      }),
    ).toThrow('Request details are invalid');
  });

  it('rejects invalid select and date values', () => {
    expect(() =>
      service.validate(RequestType.EMPLOYEE_TERMINATION, {
        ...VALID_DETAILS[RequestType.EMPLOYEE_TERMINATION],
        terminationType: 'not-a-type',
        terminationDate: '02/01/2026',
      }),
    ).toThrow('Request details are invalid');
  });

  it('rejects details that are not an object', () => {
    expect(() =>
      service.validate(RequestType.EMPLOYEE_TERMINATION, 'invalid' as any),
    ).toThrow(AppException);
  });
});
