import { HttpException, HttpStatus } from '@nestjs/common';

export interface ErrorResponseI {
  message: string;
  status?: number;
  location?: string;
  /** Lets the client tell this error apart from others with the same status. */
  code?: string;
  /** What the client needs to recover, e.g. who has to be replaced. */
  data?: unknown;
}

export class AppException extends HttpException {
  constructor(
    message: string,
    status: number = HttpStatus.BAD_REQUEST,
    readonly code?: string,
    readonly data?: unknown,
  ) {
    super(message, status);
  }
}
