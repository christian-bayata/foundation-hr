import { AppException, ErrorResponseI } from './app-exception';

export const AppResponse = {
  success: (message: string, statusCode = 200, data: unknown = {}) => ({
    message,
    status: true,
    statusCode,
    data,
  }),

  error: (err: ErrorResponseI): never => {
    // Services catch and rethrow, so an AppException keeps its code and data. A
    // library error's own code (e.g. Mongo's 11000) is never passed on.
    const own = !(err instanceof Error) || err instanceof AppException;
    throw new AppException(
      err.message,
      err.status ?? 500,
      own ? err.code : undefined,
      own ? err.data : undefined,
    );
  },
};
