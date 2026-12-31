import {
  ArrayNotEmpty,
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AssignRoleDto {
  @IsString()
  @IsNotEmpty({ message: 'User ID is required.' })
  userId: string;

  @IsString()
  @IsNotEmpty({ message: 'Role ID is required.' })
  roleId: string;
}

export class BulkAssignRoleDto {
  @IsString()
  @IsNotEmpty({ message: 'Role ID is required.' })
  roleId: string;

  @IsArray()
  @IsNotEmpty({ message: 'At least one user ID is required.' })
  userIds: string[];
}

export class RemoveRoleDto {
  @IsString()
  @IsNotEmpty({ message: 'User ID is required.' })
  userId: string;

  @IsString()
  @IsNotEmpty({ message: 'Role ID is required.' })
  roleId: string;
}

/** The role a department's current HOD moves to when someone replaces them. */
export class ReplacedHeadDto {
  @IsMongoId({ message: 'Replaced head user ID must be a valid MongoDB ID.' })
  userId: string;

  @IsMongoId({ message: 'New role ID must be a valid MongoDB ID.' })
  newRoleId: string;
}

/** Who takes over the direct reports of someone becoming HOD. */
export class NewLineManagerDto {
  @IsMongoId({ message: 'User ID must be a valid MongoDB ID.' })
  userId: string;

  @IsMongoId({ message: 'New line manager ID must be a valid MongoDB ID.' })
  newLineManagerId: string;
}

export class MoveAdminsToRoleDto {
  @IsArray({ message: 'User IDs must be an array.' })
  @ArrayNotEmpty({ message: 'At least one user ID is required.' })
  @IsMongoId({
    each: true,
    message: 'Each user ID must be a valid MongoDB ID.',
  })
  userIds: string[];

  /** Needed when a department of the new HODs already has one. */
  @IsOptional()
  @IsArray({ message: 'Replaced heads must be an array.' })
  @ValidateNested({ each: true })
  @Type(() => ReplacedHeadDto)
  replacedHeads?: ReplacedHeadDto[];

  /** Needed for each new HOD who has direct reports. */
  @IsOptional()
  @IsArray({ message: 'New line managers must be an array.' })
  @ValidateNested({ each: true })
  @Type(() => NewLineManagerDto)
  newLineManagers?: NewLineManagerDto[];
}
