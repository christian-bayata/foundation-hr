import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdateApprovalRouteDto {
  @IsString({ message: 'Route id must be a string.' })
  @IsNotEmpty({ message: 'Route id is required.' })
  routeId: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'Route name must be a string.' })
  @IsNotEmpty({ message: 'Route name cannot be empty.' })
  @MaxLength(160, {
    message: 'Route name must be at most 160 characters.',
  })
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray({ message: 'Approvers must be an array.' })
  @ArrayMinSize(1, { message: 'At least one approver is required.' })
  @ArrayUnique({ message: 'Approvers must not contain duplicates.' })
  @IsString({ each: true, message: 'Approver role is not valid.' })
  approverRoleIds?: string[];
}
