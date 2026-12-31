import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';

/**
 * The signed-in person. `id` is their person id: the employee id when they
 * have an employee record, otherwise their admin user id. The same person has
 * the same id whichever account the request was made with.
 */
export interface Actor {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  isEmployee: boolean;
  /** Owner, HR admin, or an admin with edit rights on the performance module. */
  isAdmin: boolean;
  /** An admin with view rights only: reads everything an admin does. */
  isViewer: boolean;
  /** Owner or HR admin; approves restricted exports and sees fairness data. */
  isHrLead: boolean;
  /**
   * The people of an HOD's department, themselves left out: the HOD reads their
   * records but changes nothing. Missing for everyone else.
   */
  departmentPeople?: string[];
  roleLabel: string;
}

export const canReadAll = (actor: Actor): boolean =>
  actor.isAdmin || actor.isViewer;

/** Reads this person's records without having a part in them. */
export const canReadPerson = (
  actor: Actor,
  personId?: string | null,
): boolean =>
  canReadAll(actor) ||
  Boolean(personId && actor.departmentPeople?.includes(personId));

/** Query conditions for the department an HOD may read; none for others. */
export const departmentClause = (
  actor: Actor,
): { 'person.id': { $in: string[] } }[] =>
  actor.departmentPeople?.length
    ? [{ 'person.id': { $in: actor.departmentPeople } }]
    : [];

export const PERFORMANCE_ADMIN_KEY = 'performanceAdmin';

/** Performance admins only; for reads, view rights on the module are enough. */
export const AdminOnly = () => SetMetadata(PERFORMANCE_ADMIN_KEY, true);

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Actor =>
    context.switchToHttp().getRequest().performanceActor,
);
