import { EmployeeStatus, EmployeeType, JobType } from '../enum/employee.enum';

export interface ListEmployeeQuery {
  search?: string;
  departmentCode?: string;
  jobTitleCode?: string;
  jobType?: JobType;
  status?: EmployeeStatus;
  /** Statuses to leave out when no single status is requested. */
  excludeStatuses?: EmployeeStatus[];
  location?: string;
  supervisorId?: string;
  lineManagerId?: string;
  /** Only these employees; set for callers limited to a department. */
  employeeIds?: string[];
  organizationId?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  batch?: number;
  limit?: number;
}

export interface ListEmployeeFilters {
  search?: string;
  departmentCode?: string;
  jobTitleCode?: string;
  jobType?: JobType;
  status?: EmployeeStatus;
  /** Statuses to leave out when no single status is requested. */
  excludeStatuses?: EmployeeStatus[];
  location?: string;
  supervisorId?: string;
  lineManagerId?: string;
  employeeIds?: string[];
  organizationId?: string;
  /** Ids of employees with approved leave covering today. */
  onLeaveIds?: string[];
}

export interface LineManagerSummary {
  firstName: string | null;
  lastName: string | null;
  email: string;
}

export interface EmployeeDirectoryEntry {
  _id: string;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  email: string | null;
  avatarUrl: string | null;
  employeeId: string | null;
  departmentCode: string | null;
  jobTitleCode: string | null;
  supervisorId: string | null;
  supervisor: {
    id: string;
    name: string;
    avatar: string | null;
    avatarUrl: string | null;
  } | null;
  lineManagerId: string | null;
  lineManager: LineManagerSummary | null;
  location: string | null;
  status: string;
}

export interface PaginatedResult<T> {
  data: T[];
  count: number;
}

export interface HierarchyTreeNode {
  children: HierarchyTreeNode[];
  [key: string]: any;
}
