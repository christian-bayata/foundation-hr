import type { Types } from 'mongoose';
import { SystemRole } from '../../../auth/enum/role.enum';
import { AdminStatus } from '../enum/admin-status.enum';
import { UserRoleDocument } from '../entity/user-role.schema';

/**
 * A role assignment carrying the `createdAt` that `@Schema({ timestamps: true })`
 * writes. Mongoose's Document type does not declare the timestamp fields, so the
 * Company admin table's Date created column reads them through this alias.
 */
export type TimestampedUserRole = UserRoleDocument & { createdAt?: Date };

export interface ListCompanyAdminQuery {
  q?: string;
  status?: AdminStatus;
  /** System role keys or role ids, repeated or separated by commas. */
  role?: string | string[];
  job_title?: string;
  added_by?: string;
  /** The id of the user who added the admin. */
  addedBy?: string;
  date_created?: string;
  sort_by?: 'date_created' | 'name' | 'status';
  sort_dir?: 'asc' | 'desc';
  batch?: number;
  limit?: number;
}

export interface ListCompanyAdminFilters {
  organizationId: string;
  roleIds: Types.ObjectId[];
  includeCompanyAdminAssignments?: boolean;
  status?: AdminStatus;
  addedById?: string;
  dateCreatedRange?: { from: Date; to: Date };
  userIds?: string[];
  jobTitleCodes?: string[];
  jobTitleUserIds?: string[];
}

export interface CompanyAdminRoleView {
  id: string;
  name: string;
  systemRole: SystemRole | null;
}

export interface CompanyAdminActorView {
  id: string;
  name: string;
}

export interface CompanyAdminRow {
  id: string;
  userId: string;
  /** The admin's employee _id; null for external admins. */
  employeeId: string | null;
  /** The admin's avatar, falling back to their linked employee's. */
  avatarUrl: string | null;
  firstName: string | null;
  lastName: string | null;
  name: string;
  email: string;
  status: AdminStatus;
  role: CompanyAdminRoleView | null;
  jobTitle: string | null;
  /** People with this admin as `supervisorId`, pending invites included. */
  directReportsCount: number;
  isBillingContact: boolean;
  isAuthorizedRepresentative: boolean;
  systemSettings: boolean;
  assignments: string[];
  /** Null for the owner. */
  addedBy: CompanyAdminActorView | null;
  dateCreated: Date | null;
}

export interface PaginatedResult<T> {
  data: T[];
  count: number;
}

export const ADMIN_ASSIGNMENT_LABELS = {
  isBillingContact: 'Billing Contact',
  isAuthorizedRepresentative: 'Authorized Representative',
} as const;
