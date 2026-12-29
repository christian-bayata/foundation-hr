import { HttpStatus } from '@nestjs/common';
import { AppResponse } from '../../../../common/response/app-response';

export const badRequest = (message: string): never =>
  AppResponse.error({ message, status: HttpStatus.BAD_REQUEST });

export const forbidden = (message: string): never =>
  AppResponse.error({ message, status: HttpStatus.FORBIDDEN });

export const notFound = (message: string): never =>
  AppResponse.error({ message, status: HttpStatus.NOT_FOUND });

/** The record is not in a state that allows the action, or changed meanwhile. */
export const conflict = (message: string): never =>
  AppResponse.error({ message, status: HttpStatus.CONFLICT });
