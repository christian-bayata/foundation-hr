import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateApprovalRouteDto {
  @IsString({ message: 'Route name must be a string.' })
  @IsNotEmpty({ message: 'Route name is required.' })
  @MaxLength(160, {
    message: 'Route name must be at most 160 characters.',
  })
  name: string;

  // Organization role ids, in approval order.
  @IsArray({ message: 'Approvers must be an array.' })
  @ArrayMinSize(1, { message: 'At least one approver is required.' })
  @ArrayUnique({ message: 'Approvers must not contain duplicates.' })
  @IsString({ each: true, message: 'Approver role is not valid.' })
  approverRoleIds: string[];
}
