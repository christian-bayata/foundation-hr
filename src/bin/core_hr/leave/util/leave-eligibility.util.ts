import type { EmployeeDocument } from '../../employee/entity/employee.schema';
import { EmployeeType } from '../../employee/enum/employee.enum';
import type { LeaveEntitlementSettings } from '../../organization/entity/organization.schema';
import { EmploymentType } from '../../../generic/setting/employee-profiles/enum/employee-profile.enum';

const ALL_TYPES = Object.values(EmploymentType);

/**
 * The employment types that may take leave. An empty list that was never
 * seeded or saved restricts nobody.
 */
export function allowedLeaveEmploymentTypes(
  settings?: Pick<
    LeaveEntitlementSettings,
    'employmentTypes' | 'employmentTypesConfigured'
  > | null,
): EmploymentType[] {
  const types = settings?.employmentTypes ?? [];
  if (types.length === 0 && !settings?.employmentTypesConfigured) {
    return [...ALL_TYPES];
  }
  return [...types];
}

/** A contractor is `contract`; everyone else is their job type. */
export function employmentTypeOf(
  employee: Pick<EmployeeDocument, 'employeeType' | 'jobType'>,
): EmploymentType | null {
  if (employee.employeeType === EmployeeType.CONTRACTOR) {
    return EmploymentType.CONTRACT;
  }
  return (employee.jobType as string as EmploymentType | null) ?? null;
}

export function isEligibleForLeave(
  employee: Pick<EmployeeDocument, 'employeeType' | 'jobType'>,
  allowed: EmploymentType[],
): boolean {
  const type = employmentTypeOf(employee);
  // Nobody has said what this person is: only a restriction can't place them.
  if (!type) return ALL_TYPES.every((item) => allowed.includes(item));
  return allowed.includes(type);
}
