import { IsOptional } from 'class-validator';

export class OnboardingContractDto {
  /** The signed contract: { url, publicId, fileName, format, size }. */
  @IsOptional()
  finalContract?: Record<string, any>;
}
