import { IsNotEmpty, IsString } from 'class-validator';

export class ApprovalRouteQueryDto {
  @IsString({ message: 'Route id must be a string.' })
  @IsNotEmpty({ message: 'Route id is required.' })
  routeId: string;
}
