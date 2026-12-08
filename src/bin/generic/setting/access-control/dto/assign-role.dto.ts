import {
  ArrayNotEmpty,
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsString,
} from 'class-validator';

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

export class MoveAdminsToRoleDto {
  @IsArray({ message: 'User IDs must be an array.' })
  @ArrayNotEmpty({ message: 'At least one user ID is required.' })
  @IsMongoId({ each: true, message: 'Each user ID must be a valid MongoDB ID.' })
  userIds: string[];
}
