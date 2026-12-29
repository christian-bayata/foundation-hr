import { Injectable } from '@nestjs/common';
import { EmployeeStatus } from '../../../core_hr/employee/enum/employee.enum';
import { badRequest } from '../util/fail';
import { addDays } from '../util/format';
import { PeopleRepository } from './people.repository';

export interface Person {
  id: string;
  name: string;
  email: string;
  /** False for an admin with no employee record, e.g. some owners. */
  isEmployee: boolean;
  employeeCode: string | null;
  jobTitle: string | null;
  jobTitleCode: string | null;
  departmentId: string | null;
  departmentCode: string | null;
  department: string | null;
  managerId: string | null;
  managerName: string | null;
  jobType: string | null;
  employeeType: string | null;
  sex: string | null;
  employmentDate: Date | null;
  avatarUrl: string | null;
  active: boolean;
  onProbation: boolean;
  onNotice: boolean;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  headId: string | null;
  headName: string | null;
}

/** What is copied onto records, so history keeps the name and team of the time. */
export type PersonRef = Pick<
  Person,
  'id' | 'name' | 'jobTitle' | 'departmentId' | 'department'
>;

export const personRef = ({
  id,
  name,
  jobTitle,
  departmentId,
  department,
}: Person): PersonRef => ({
  id,
  name,
  jobTitle,
  departmentId,
  department,
});

const WORKING: string[] = [EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE];

/** The end of a probation period such as "3M" or "1Y"; null when there is none. */
export function probationEnd(
  start: Date | null,
  period: string | null,
): Date | null {
  const match = /^(\d+)([MY])$/i.exec(period ?? '');
  if (!start || !match) return null;
  const end = new Date(start);
  end.setUTCMonth(
    end.getUTCMonth() +
      Number(match[1]) * (match[2]!.toUpperCase() === 'Y' ? 12 : 1),
  );
  return end;
}

/** Everyone in the organization at one moment, keyed by person id. */
export class Directory {
  constructor(
    readonly people: Map<string, Person>,
    readonly departments: Department[],
    private readonly aliases: Map<string, string>,
  ) {}

  /** Looks a person up by employee id or admin user id. */
  get(id: string | null | undefined): Person | undefined {
    return id ? this.people.get(this.aliases.get(id) ?? id) : undefined;
  }

  require(id: string, what = 'person'): Person {
    return (
      this.get(id) ?? badRequest(`The ${what} is not in this organization`)
    );
  }

  requireEmployee(id: string, what = 'employee'): Person {
    const person = this.require(id, what);
    return person.isEmployee && person.active
      ? person
      : badRequest(`The ${what} is not an active employee`);
  }

  employees(): Person[] {
    return [...this.people.values()].filter(
      (person) => person.isEmployee && person.active,
    );
  }

  reportsOf(managerId: string): Person[] {
    return this.employees().filter((person) => person.managerId === managerId);
  }

  department(id: string | null | undefined): Department | undefined {
    return this.departments.find((item) => item.id === id);
  }

  headedBy(personId: string): Department[] {
    return this.departments.filter((item) => item.headId === personId);
  }

  isHead(personId: string): boolean {
    return this.headedBy(personId).length > 0;
  }
}

@Injectable()
export class PeopleService {
  constructor(private readonly repository: PeopleRepository) {}

  async directory(
    organizationId: string,
    now = new Date(),
  ): Promise<Directory> {
    const [employees, admins, departments, titles, leaving] = await Promise.all(
      [
        this.repository.employees(organizationId),
        this.repository.admins(organizationId),
        this.repository.departments(organizationId),
        this.repository.jobTitles(organizationId),
        this.repository.leavingEmployeeIds(organizationId),
      ],
    );

    const fullName = (doc: any) =>
      [doc.firstName, doc.lastName].filter(Boolean).join(' ') || doc.email;
    const byEmail = new Map<string, string>(
      employees.map((e) => [e.email?.toLowerCase(), String(e._id)]),
    );
    const aliases = new Map<string, string>();
    for (const admin of admins) {
      const employeeId = byEmail.get(admin.email?.toLowerCase());
      if (employeeId) aliases.set(String(admin._id), employeeId);
    }
    const canonical = (id: unknown): string | null =>
      id ? (aliases.get(String(id)) ?? String(id)) : null;

    const titleNames = new Map(titles.map((title) => [title.code, title.name]));
    const departmentByCode = new Map(
      departments.map((item) => [item.code, item]),
    );
    const onNotice = new Set(leaving);
    const people = new Map<string, Person>();

    for (const employee of employees) {
      const id = String(employee._id);
      const department = departmentByCode.get(employee.departmentCode);
      const probation = probationEnd(
        employee.employmentDate,
        employee.probationPeriod,
      );
      const managerId =
        canonical(employee.lineManagerId) ?? canonical(employee.supervisorId);
      people.set(id, {
        id,
        name: fullName(employee),
        email: employee.email,
        isEmployee: true,
        employeeCode: employee.employeeId ?? null,
        jobTitleCode: employee.jobTitleCode ?? null,
        jobTitle:
          titleNames.get(employee.jobTitleCode) ??
          employee.jobTitleCode ??
          null,
        departmentId: department ? String(department._id) : null,
        departmentCode: employee.departmentCode ?? null,
        department: department?.name ?? employee.departmentCode ?? null,
        managerId: managerId === id ? null : managerId,
        managerName: null,
        jobType: employee.jobType ?? null,
        employeeType: employee.employeeType ?? null,
        sex: employee.personalDetails?.sex ?? null,
        employmentDate: employee.employmentDate ?? null,
        avatarUrl: employee.avatarUrl ?? null,
        active: WORKING.includes(employee.status),
        onProbation: Boolean(probation && probation > now),
        onNotice: onNotice.has(id),
      });
    }
    for (const admin of admins) {
      const id = String(admin._id);
      if (aliases.has(id)) continue;
      people.set(id, {
        id,
        name: fullName(admin),
        email: admin.email,
        isEmployee: false,
        employeeCode: null,
        jobTitleCode: null,
        jobTitle: null,
        departmentId: null,
        departmentCode: null,
        department: null,
        managerId: null,
        managerName: null,
        jobType: null,
        employeeType: null,
        sex: null,
        employmentDate: null,
        avatarUrl: null,
        active: true,
        onProbation: false,
        onNotice: false,
      });
    }
    for (const person of people.values()) {
      person.managerName = person.managerId
        ? (people.get(person.managerId)?.name ?? null)
        : null;
    }

    return new Directory(
      people,
      departments.map((item) => {
        const headId = canonical(item.headOfDepartmentId);
        return {
          id: String(item._id),
          code: item.code,
          name: item.name,
          headId,
          headName: headId ? (people.get(headId)?.name ?? null) : null,
        };
      }),
      aliases,
    );
  }
}

export const joinedWithin = (
  person: Person,
  days: number,
  now = new Date(),
): boolean =>
  Boolean(
    person.employmentDate &&
    new Date(person.employmentDate) > addDays(now, -days),
  );
