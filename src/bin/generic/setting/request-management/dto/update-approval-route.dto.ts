import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApproverRole } from '../enum/request-management.enum';

export class UpdateApprovalRouteDto {
  @IsString({ message: 'Route id must be a string.' })
  @IsNotEmpty({ message: 'Route id is required.' })
  routeId: string;

  @IsOptional()
  @IsString({ message: 'Route name must be a string.' })
  @IsNotEmpty({ message: 'Route name cannot be empty.' })
  @MaxLength(160, {
    message: 'Route name must be at most 160 characters.',
  })
  name?: string;

  @IsOptional()
  @IsArray({ message: 'Approvers must be an array.' })
  @ArrayMinSize(1, { message: 'At least one approver is required.' })
  @IsEnum(ApproverRole, {
    each: true,
    message: 'Approver role is not valid.',
  })
  approvers?: ApproverRole[];
}
