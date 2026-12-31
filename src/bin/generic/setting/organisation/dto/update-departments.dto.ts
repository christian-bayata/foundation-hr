import {
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateDepartmentDto {
  @IsString()
  @IsNotEmpty({
    message: 'Department name must not be empty.',
  })
  @MaxLength(120, {
    message: 'Department name must be at most 120 characters.',
  })
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  headOfDepartmentId?: string | null;

  /** The role the current HOD moves to when they are replaced or removed. */
  @IsMongoId({
    message: 'Previous head new role ID must be a valid MongoDB ID.',
  })
  @IsOptional()
  previousHeadNewRoleId?: string;

  /** Who takes over the new HOD's direct reports, if they have any. */
  @IsMongoId({ message: 'New line manager ID must be a valid MongoDB ID.' })
  @IsOptional()
  newLineManagerId?: string;

  /** The parent department's id. */
  @IsString()
  @IsOptional()
  parentDepartmentId?: string | null;

  @IsString()
  @IsOptional()
  @MaxLength(50, {
    message: 'Parent department code must be at most 50 characters.',
  })
  parentCode?: string | null;
}

export class DepartmentCodeQueryDto {
  @IsString()
  @IsNotEmpty({
    message: 'Department code is required.',
  })
  @MaxLength(50, {
    message: 'Department code must be at most 50 characters.',
  })
  code: string;
}
