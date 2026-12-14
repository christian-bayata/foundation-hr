import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DECLINE_REASONS, RequestStatus } from '../enum/request-record.enum';

export class RequestValueDto {
  @IsString()
  @IsNotEmpty()
  key: string;

  // text, dropdown and date: a string; number: a number;
  // file: { fileName, url }.
  @IsNotEmpty({ message: 'A value is required.' })
  value: unknown;
}

export class RequestAttachmentInputDto {
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @IsString()
  @IsNotEmpty()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;

  @IsOptional()
  @IsString()
  format?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  size?: number;
}

class RequestBodyDto {
  @IsOptional()
  @IsString()
  employeeId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RequestValueDto)
  values?: RequestValueDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RequestAttachmentInputDto)
  attachments?: RequestAttachmentInputDto[];
}

export class SendRequestDto extends RequestBodyDto {
  @IsString()
  @IsNotEmpty()
  requestType: string;
}

export class SaveRequestDraftDto extends RequestBodyDto {
  @IsString()
  @IsNotEmpty()
  requestType: string;
}

export class UpdateRequestDraftDto extends RequestBodyDto {
  @IsString()
  @IsNotEmpty()
  draftId: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  requestType?: string;
}

export class SelfServiceSendDto {
  @IsString()
  @IsNotEmpty()
  requestType: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => RequestValueDto)
  values?: RequestValueDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RequestAttachmentInputDto)
  attachments?: RequestAttachmentInputDto[];
}

export class ResendRequestDto extends RequestBodyDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  @IsOptional()
  @IsString()
  requestType?: string;
}

export class RequestIdDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;
}

export class SignatureImageDto {
  @IsString()
  @IsNotEmpty()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;
}

export class IssuedFileDto {
  @IsString()
  @IsNotEmpty()
  url: string;

  @IsOptional()
  @IsString()
  publicId?: string;
}

// Carried by the call that issues the letter; ignored by any other call.
export class IssuedFileBodyDto extends RequestIdDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => IssuedFileDto)
  issuedFile?: IssuedFileDto;
}

export class SignRequestDto extends IssuedFileBodyDto {
  @ValidateNested()
  @Type(() => SignatureImageDto)
  signature: SignatureImageDto;
}

export class ApproveRequestDto extends IssuedFileBodyDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class DeclineRequestDto extends RequestIdDto {
  @IsIn(DECLINE_REASONS as unknown as string[], {
    message: `reason must be one of: ${DECLINE_REASONS.join(', ')}`,
  })
  reason: string;

  @IsString()
  @IsNotEmpty({ message: 'A message is required.' })
  @MaxLength(2000)
  message: string;
}

export class QueryRequestMessageDto extends RequestIdDto {
  @IsString()
  @IsNotEmpty({ message: 'A message is required.' })
  @MaxLength(2000)
  message: string;
}

export class DraftIdQueryDto {
  @IsString()
  @IsNotEmpty()
  draftId: string;
}

export class RequestIdQuery {
  @IsString()
  @IsNotEmpty()
  requestId: string;
}

class ListQueryDto {
  @IsOptional()
  @IsIn(Object.values(RequestStatus))
  status?: RequestStatus;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsString()
  requestType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  batch?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ListRequestsQueryDto extends ListQueryDto {
  @IsOptional()
  @IsIn(['your', 'employee', 'approvals'])
  scope?: 'your' | 'employee' | 'approvals';

  // Only requests this admin can act on right now.
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  myTurn?: boolean;
}

export class ListSelfServiceQueryDto extends ListQueryDto {
  @IsOptional()
  @IsIn(['raised', 'sent_to_me'])
  scope?: 'raised' | 'sent_to_me';
}
