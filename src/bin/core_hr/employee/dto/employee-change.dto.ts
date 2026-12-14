import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DashboardActivityType } from '../../dashboard/enum/dashboard.enum';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'Effective date must be a date in YYYY-MM-DD format.';

export class RoleChangeDto {
  @IsString({ message: 'Job title is required.' })
  @IsNotEmpty({ message: 'Job title is required.' })
  jobTitleCode: string;

  @IsString({ message: 'Department is required.' })
  @IsNotEmpty({ message: 'Department is required.' })
  departmentCode: string;

  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  effectiveDate: string;

  @IsOptional()
  @IsString({ message: 'Reason must be text.' })
  @MaxLength(1000, { message: 'Reason must be at most 1000 characters.' })
  reason?: string;

  @IsOptional()
  @IsBoolean({ message: 'isPromotion must be true or false.' })
  isPromotion?: boolean;
}

export class SalaryChangeDto {
  @Type(() => Number)
  @IsNumber({}, { message: 'Salary must be a number.' })
  @Min(0, { message: 'Salary cannot be negative.' })
  salary: number;

  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  effectiveDate: string;

  @IsOptional()
  @IsString({ message: 'Reason must be text.' })
  @MaxLength(1000, { message: 'Reason must be at most 1000 characters.' })
  reason?: string;
}

export class EmployeeActivitiesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Batch must be an integer.' })
  @Min(1, { message: 'Batch must be at least 1.' })
  batch?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(50, { message: 'Limit must be at most 50.' })
  limit?: number;

  @IsOptional()
  @IsEnum(DashboardActivityType, { message: 'Activity type is not valid.' })
  type?: DashboardActivityType;
}
