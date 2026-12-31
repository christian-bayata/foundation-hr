import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ReplacedHeadDto } from '../../../generic/setting/access-control/dto/assign-role.dto';
import { IRequest } from '../../../../common';
import {
  ContactType,
  ContractDuration,
  EmployeeType,
  JobType,
  ProbationPeriod,
  WorkMode,
} from '../enum/employee.enum';
import {
  AcademicInfo,
  EmployeeUploadedDocument,
  FinanceInformation,
  HomeAddress,
  PersonalDetails,
} from '../entity/employee.schema';
import type { ContractDetailsInput } from '../entity/employee.schema';
import { EmployeeContactDto } from './onboarding-contacts.dto';

export interface SupervisorInput {
  id: string;
  name: string;
  avatar: string;
}

export class CreateEmployeeDto {
  @IsOptional()
  @IsEnum(EmployeeType, { message: 'Invalid employee type.' })
  employeeType?: EmployeeType;

  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsString()
  middleName?: string;

  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsDateString()
  employmentDate?: string;

  @IsOptional()
  @IsString()
  inviteId?: string;

  @IsOptional()
  @IsEnum(ContractDuration, { message: 'Invalid contract duration.' })
  contractDuration?: ContractDuration;

  @IsOptional()
  @IsEnum(JobType, { message: 'Invalid employment type.' })
  jobType?: JobType;

  @IsOptional()
  @IsEnum(WorkMode, { message: 'Invalid work mode.' })
  workMode?: WorkMode;

  @IsOptional()
  probationPeriod?: ProbationPeriod;

  @IsOptional()
  @IsString()
  departmentCode?: string;

  @IsOptional()
  @IsString()
  jobTitleCode?: string;

  /** For records only. Null or an empty string clears it. */
  @ValidateIf((dto) => ![undefined, null, ''].includes(dto.personalEmail))
  @IsEmail({}, { message: 'Personal email must be a valid email address.' })
  personalEmail?: string | null;

  @IsOptional()
  @IsMongoId({ message: 'Line manager id must be a valid MongoDB ID.' })
  supervisorId?: string | null;

  @IsOptional()
  @IsMongoId({ message: 'Line manager id must be a valid MongoDB ID.' })
  lineManagerId?: string | null;

  @IsOptional()
  @IsNumber()
  salary?: number;

  @IsOptional()
  @IsString()
  salaryCurrency?: string;

  /** Contractor-only fields; checked in EmployeeService. */
  @IsOptional()
  contractDetails?: ContractDetailsInput;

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

  req?: IRequest;
}

/** Body of POST /employees/create: items are validated one by one in the service. */
export class CreateEmployeesDto {
  employees: Record<string, any>[];
}

export class UpdateEmployeeDto extends CreateEmployeeDto {
  /** The id or code of the department to move the employee to. */
  @IsOptional()
  @IsString()
  departmentId?: string | null;

  @IsOptional()
  personalDetails?: PersonalDetails;

  @IsOptional()
  homeAddress?: HomeAddress;

  @IsOptional()
  academicInfo?: AcademicInfo;

  @IsOptional()
  financeInformation?: FinanceInformation;

  @IsOptional()
  contacts?: EmployeeContactDto[];

  @IsOptional()
  documents: EmployeeUploadedDocument[];
}
