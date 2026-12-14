import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Sex } from '../../../core_hr/employee/enum/employee.enum';
import { PHONE_MESSAGE, PHONE_PATTERN } from '../account.constants';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** PATCH /account/admin/personal-info */
export class AdminPersonalInfoDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'First name is required.' })
  firstName: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Last name is required.' })
  lastName: string;

  @IsOptional()
  @IsEnum(Sex, { message: 'Gender must be male or female.' })
  sex?: Sex;

  @IsOptional()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Home address is required.' })
  homeAddress: string;
}

export class EmployeePersonalDetailsEditDto {
  @IsOptional()
  @IsEnum(Sex, { message: 'Gender must be male or female.' })
  sex?: Sex;

  @IsOptional()
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;
}

export class EmployeeHomeAddressEditDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Home address cannot be empty.' })
  address?: string;
}

/** PATCH /account/employee/personal-info */
export class EmployeePersonalInfoDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'First name is required.' })
  firstName: string;

  /** A blank value clears it. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  middleName?: string | null;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Last name is required.' })
  lastName: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => EmployeePersonalDetailsEditDto)
  personalDetails?: EmployeePersonalDetailsEditDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => EmployeeHomeAddressEditDto)
  homeAddress?: EmployeeHomeAddressEditDto;
}
