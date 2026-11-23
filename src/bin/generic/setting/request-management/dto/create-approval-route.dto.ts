import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApproverRole } from '../enum/request-management.enum';

export class CreateApprovalRouteDto {
  @IsString({ message: 'Route name must be a string.' })
  @IsNotEmpty({ message: 'Route name is required.' })
  @MaxLength(160, {
    message: 'Route name must be at most 160 characters.',
  })
  name: string;

  @IsArray({ message: 'Approvers must be an array.' })
  @ArrayMinSize(1, { message: 'At least one approver is required.' })
  @IsEnum(ApproverRole, {
    each: true,
    message: 'Approver role is not valid.',
  })
  approvers: ApproverRole[];
}
