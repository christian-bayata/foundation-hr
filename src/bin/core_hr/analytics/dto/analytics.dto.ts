import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { EmployeeType, Religion } from '../../employee/enum/employee.enum';

export class EmployeeAnalysisQueryDto {
  @IsOptional()
  @IsString({ message: 'Search must be a string.' })
  @MaxLength(120, { message: 'Search must be at most 120 characters.' })
  search?: string;

  @IsOptional()
  @IsString({ message: 'Department code must be a string.' })
  departmentCode?: string;

  @IsOptional()
  @IsEnum(EmployeeType, { message: 'Employee type is not valid.' })
  employeeType?: EmployeeType;

  @IsOptional()
  @IsEnum(Religion, { message: 'Religion is not valid.' })
  religion?: Religion;

  @IsOptional()
  @IsString({ message: 'State must be a string.' })
  state?: string;

  @IsOptional()
  @IsString({ message: 'Job title code must be a string.' })
  jobTitleCode?: string;
}

export class OnboardingAnalysisQueryDto extends EmployeeAnalysisQueryDto {}

export class LeaveAnalysisQueryDto extends EmployeeAnalysisQueryDto {}

export class OffboardingAnalysisQueryDto extends EmployeeAnalysisQueryDto {}
