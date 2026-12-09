import { AsyncLocalStorage } from 'async_hooks';
import { HttpStatus } from '@nestjs/common';
import { AppResponse } from '../response/app-response';

/**
 * What a Management Self-Service (MSS) admin is limited to: the employees whose
 * `supervisorId` is the admin's user id.
 */
export interface MssScope {
  supervisorId: string;
  employeeIds: string[];
  /** The admin's own employee record, which self-service actions may touch. */
  selfEmployeeId?: string;
}

interface MssStore {
  resolve: () => Promise<MssScope | null>;
  cached?: Promise<MssScope | null>;
}

const storage = new AsyncLocalStorage<MssStore>();

/**
 * Per-request access to the MSS scope, so services can enforce it without every
 * method taking the user. The scope is resolved lazily, once per request, and is
 * null when the caller is not an MSS admin or when there is no request (jobs,
 * unit tests), meaning no restriction.
 */
export class MssContext {
  static run<T>(resolve: () => Promise<MssScope | null>, fn: () => T): T {
    return storage.run({ resolve }, fn);
  }

  /** The caller's scope, or null when they are not restricted. */
  static async scope(): Promise<MssScope | null> {
    const store = storage.getStore();
    if (!store) return null;
    store.cached ??= store.resolve();
    return store.cached;
  }

  /** The direct-report ids a restricted caller may see; null when unrestricted. */
  static async employeeIds(): Promise<string[] | null> {
    return (await MssContext.scope())?.employeeIds ?? null;
  }

  /**
   * @throws {403} The caller is an MSS admin and the employee is not their direct report
   */
  static async assertEmployee(
    employeeId: string | null | undefined,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (!scope) return;

    const id = employeeId ? String(employeeId) : null;
    if (
      !id ||
      (!scope.employeeIds.includes(id) && id !== scope.selfEmployeeId)
    ) {
      AppResponse.error({
        message: 'This employee is not one of your direct reports',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /**
   * An MSS admin may only put employees under themselves, so a supervisor they
   * set must be their own id.
   *
   * @throws {403} The caller is an MSS admin and `supervisorId` is someone else
   */
  static async assertOwnSupervisor(
    supervisorId: string | null | undefined,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (!scope) return;

    if (supervisorId !== scope.supervisorId) {
      AppResponse.error({
        message: 'You can only assign employees to yourself as supervisor',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /** Keeps only the employees a restricted caller may see; all of them otherwise. */
  static async filterEmployees<T extends { _id?: unknown }>(
    employees: T[],
  ): Promise<T[]> {
    const ids = await MssContext.employeeIds();
    if (!ids) return employees;
    return employees.filter((employee) => ids.includes(String(employee._id)));
  }

  /**
   * A query fragment limiting per-employee records (requests, leave) to the
   * caller's direct reports. Empty when the caller is not restricted.
   */
  static async employeeFilter(): Promise<{ employeeId?: { $in: string[] } }> {
    const ids = await MssContext.employeeIds();
    return ids ? { employeeId: { $in: ids } } : {};
  }
}
