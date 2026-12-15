import { EmployeeChange } from './entity/employee-change.schema';
import {
  EmployeeChangeAction,
  EmployeeChangeType,
} from './enum/employee-change.enum';

export interface ChangeActivityEmployee {
  employeeId: string;
  employeeUniqueId: string | null;
  employeeName: string;
  avatarUrl: string | null;
  department: string | null;
  jobTitle: string | null;
}

export interface ChangeActivity {
  id: string;
  type: string;
  action: string;
  title: string;
  description: string;
  occurredAt: string;
  actor: {
    userId: string;
    name: string | null;
    avatarUrl: string | null;
  } | null;
  employee: ChangeActivityEmployee | null;
  change: Record<string, unknown>;
}

/** A real calendar date in YYYY-MM-DD form. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Turns a logged change into the activity shape the dashboard and employee feeds share. */
export function toChangeActivity(
  change: EmployeeChange,
  employee: ChangeActivityEmployee | null,
  avatarOf: (userId: string) => string | null = () => null,
): ChangeActivity {
  const name = employee?.employeeName ?? 'An employee';
  const isSalary = change.type === EmployeeChangeType.SALARY_CHANGE;
  const isPromotion = change.type === EmployeeChangeType.PROMOTION;

  let title: string;
  let description: string;
  let detail: Record<string, unknown>;

  if (isSalary) {
    const increased = change.action === EmployeeChangeAction.INCREASED;
    title = increased ? 'Salary increased' : 'Salary decreased';
    description = `${name}'s salary was ${increased ? 'increased' : 'decreased'}`;
    detail = {
      from: {
        salary: change.from?.salary ?? null,
        ...(change.from?.salaryCurrency
          ? { salaryCurrency: change.from.salaryCurrency }
          : {}),
      },
      to: { salary: change.to?.salary ?? null },
      salaryCurrency: change.salaryCurrency ?? null,
    };
  } else {
    const jobTitle = change.to?.jobTitle ?? null;
    const department = change.to?.department ?? null;
    const place = [jobTitle, department && `in ${department}`]
      .filter(Boolean)
      .join(' ');
    title = isPromotion ? 'Promotion' : 'Role change';
    description = isPromotion
      ? `${name} was promoted${place ? ` to ${place}` : ''}`
      : `${name}'s role was changed${place ? ` to ${place}` : ''}`;
    detail = {
      from: {
        jobTitle: change.from?.jobTitle ?? null,
        department: change.from?.department ?? null,
      },
      to: { jobTitle, department },
    };
  }

  const prefix = isSalary ? 'salary' : change.type;
  return {
    id: `${prefix}:${String(change._id)}:${change.action}`,
    type: change.type,
    action: change.action,
    title,
    description,
    occurredAt: new Date(change.createdAt as Date).toISOString(),
    actor: change.actor
      ? {
          userId: change.actor.userId,
          name: change.actor.name ?? null,
          avatarUrl: avatarOf(change.actor.userId),
        }
      : null,
    employee,
    change: {
      ...detail,
      effectiveDate: change.effectiveDate,
      reason: change.reason ?? null,
    },
  };
}
