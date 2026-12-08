export enum AdminStatus {
  CREATED = 'created',
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
}

/** A deactivated or suspended assignment grants no access. */
export const grantsAccess = (assignment: { status?: AdminStatus }): boolean =>
  assignment.status !== AdminStatus.SUSPENDED &&
  assignment.status !== AdminStatus.INACTIVE;
