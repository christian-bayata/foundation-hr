import { AppResponse } from '../../../../common/response/app-response';

export const ok = async <T>(message: string, data: Promise<T> | T) =>
  AppResponse.success(message, 200, (await data) as any);
export const created = async <T>(message: string, data: Promise<T> | T) =>
  AppResponse.success(message, 201, (await data) as any);
