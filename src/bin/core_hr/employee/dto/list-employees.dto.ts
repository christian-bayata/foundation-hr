import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EmployeeStatus, JobType } from '../enum/employee.enum';

/** Drafts are not offered as a filter on the employee list. */
export const LISTABLE_EMPLOYEE_STATUSES = [
  EmployeeStatus.ACTIVE,
  EmployeeStatus.PENDING,
  EmployeeStatus.ON_LEAVE,
  EmployeeStatus.SUSPENDED,
  EmployeeStatus.TERMINATED,
] as const;

export class ListEmployeesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Batch must be an integer.' })
  @Min(1, { message: 'Batch must be at least 1.' })
  batch?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(100, { message: 'Limit must be at most 100.' })
  limit?: number;

  @IsOptional()
  @IsString({ message: 'Search must be a string.' })
  @MaxLength(120, { message: 'Search must be at most 120 characters.' })
  search?: string;

  @IsOptional()
  @IsString({ message: 'Department code must be a string.' })
  @MaxLength(120, {
    message: 'Department code must be at most 120 characters.',
  })
  departmentCode?: string;

  @IsOptional()
  @IsString({ message: 'Job title code must be a string.' })
  @MaxLength(120, { message: 'Job title code must be at most 120 characters.' })
  jobTitleCode?: string;

  @IsOptional()
  @IsIn(LISTABLE_EMPLOYEE_STATUSES, {
    message: `Status must be one of: ${LISTABLE_EMPLOYEE_STATUSES.join(', ')}.`,
  })
  status?: (typeof LISTABLE_EMPLOYEE_STATUSES)[number];

  @IsOptional()
  @IsEnum(JobType, {
    message: `Job type must be one of: ${Object.values(JobType).join(', ')}.`,
  })
  jobType?: JobType;

  @IsOptional()
  @IsMongoId({ message: 'Line manager id must be a valid MongoDB ID.' })
  supervisorId?: string;

  @IsOptional()
  @IsMongoId({ message: 'Line manager id must be a valid MongoDB ID.' })
  lineManagerId?: string;

  @IsOptional()
  @IsString({ message: 'Location must be a string.' })
  @MaxLength(120, { message: 'Location must be at most 120 characters.' })
  location?: string;

  @IsOptional()
  @IsString({ message: 'Sort field must be a string.' })
  sortBy?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'], { message: 'Sort direction must be asc or desc.' })
  sortDir?: 'asc' | 'desc';
}
