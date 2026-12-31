import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ReplacedHeadDto } from '../../../generic/setting/access-control/dto/assign-role.dto';
import { DashboardActivityType } from '../../dashboard/enum/dashboard.enum';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'Effective date must be a date in YYYY-MM-DD format.';

export class RoleChangeDto {
  @IsString({ message: 'Job title must be text.' })
  @IsNotEmpty({ message: 'Job title is required.' })
  jobTitleCode: string;

  @IsString({ message: 'Department must be text.' })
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

  /** Required when the employee is an HOD and their department changes. */
  @IsOptional()
  @IsMongoId({ message: 'New role ID must be a valid MongoDB ID.' })
  newRoleId?: string;

  /** Needed when they become HOD of a department that already has one. */
  @IsOptional()
  @IsArray({ message: 'Replaced heads must be an array.' })
  @ValidateNested({ each: true })
  @Type(() => ReplacedHeadDto)
  replacedHeads?: ReplacedHeadDto[];
}

export class SalaryChangeDto {
  @Type(() => Number)
  @IsNumber({}, { message: 'Salary must be a number.' })
  @Min(0, { message: 'Salary cannot be negative.' })
  salary: number;

  /** The currency the salary is in; the employee's current one when omitted. */
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z]{3}$/, {
    message: 'Currency must be a 3-letter code such as NGN.',
  })
  salaryCurrency?: string;

  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  effectiveDate: string;

  @IsOptional()
  @IsString({ message: 'Reason must be text.' })
  @MaxLength(1000, { message: 'Reason must be at most 1000 characters.' })
  reason?: string;
}
