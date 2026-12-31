import { AsyncLocalStorage } from 'async_hooks';
import { HttpStatus } from '@nestjs/common';
import { AppResponse } from '../response/app-response';

/**
 * What a Management Self-Service (MSS) admin is limited to: the employees whose
 * `supervisorId` is the admin's user id or, for an HOD, everyone in their
 * department.
 */
export interface MssScope {
  supervisorId: string;
  employeeIds: string[];
  /** Set when the scope is a department. Null when the admin has none. */
  department?: { code: string | null };
  /** Who else a department's people may report to. */
  supervisorIds?: string[];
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

  /** The employee ids a restricted caller may see; null when unrestricted. */
  static async employeeIds(): Promise<string[] | null> {
    return (await MssContext.scope())?.employeeIds ?? null;
  }

  /**
   * @throws {403} The caller is an MSS admin and the employee is outside their scope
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
        message: scope.department
          ? 'This employee is not in your department'
          : 'This employee is not one of your direct reports',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /**
   * @throws {403} The caller is an MSS admin and the employee is themselves
   */
  static async assertNotSelf(
    employeeId: string | null | undefined,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (scope?.selfEmployeeId && String(employeeId) === scope.selfEmployeeId) {
      AppResponse.error({
        message: 'You cannot decide your own request',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /**
   * An HOD may only place employees in their own department.
   *
   * @throws {403} The caller is an HOD and the department is another one
   */
  static async assertOwnDepartment(
    departmentCode: string | null | undefined,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (!scope?.department) return;
    if (!departmentCode || departmentCode !== scope.department.code) {
      AppResponse.error({
        message: 'You can only place employees in your own department',
        status: HttpStatus.FORBIDDEN,
      });
    }
  }

  /**
   * An MSS admin may only put employees under themselves, so a supervisor they
   * set must be their own id. An HOD may also choose the line managers of their
   * department, or none.
   *
   * @throws {403} The caller is an MSS admin and `supervisorId` is someone else
   */
  static async assertOwnSupervisor(
    supervisorId: string | null | undefined,
  ): Promise<void> {
    const scope = await MssContext.scope();
    if (!scope) return;

    if (
      scope.department &&
      (!supervisorId || scope.supervisorIds?.includes(supervisorId))
    ) {
      return;
    }

    if (supervisorId !== scope.supervisorId) {
      AppResponse.error({
        message: scope.department
          ? 'You can only choose a line manager from your department'
          : 'You can only assign employees to yourself as line manager',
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
   * caller's own people. Empty when the caller is not restricted.
   */
  static async employeeFilter(): Promise<{ employeeId?: { $in: string[] } }> {
    const ids = await MssContext.employeeIds();
    return ids ? { employeeId: { $in: ids } } : {};
  }
}
