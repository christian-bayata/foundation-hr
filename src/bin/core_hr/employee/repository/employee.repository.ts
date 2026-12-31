import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { Employee, EmployeeDocument } from '../entity/employee.schema';
import { EmployeeStatus } from '../enum/employee.enum';
import { ListEmployeeFilters } from '../interface/employee.interface';
import { PropDataInput } from '../../../../common/util/util.interface';

const SEARCHABLE_FIELDS = [
  'firstName',
  'lastName',
  'email',
  'employeeId',
  'employeeUniqueId',
];

@Injectable()
export class EmployeeRepository {
  constructor(
    @InjectModel(Employee.name)
    private readonly employeeModel: Model<EmployeeDocument>,
  ) {}

  /**
   * @Responsibility: Repo to create a new employee document
   *
   * @param data - Employee fields to persist
   * @returns {Promise<EmployeeDocument>}
   */
  async create(data: Partial<Employee>): Promise<EmployeeDocument> {
    try {
      return await this.employeeModel.create(data);
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve a single employee by where clause
   *
   * @param where - Filter query
   * @returns {Promise<EmployeeDocument | null>}
   */
  async findOne(
    where: QueryFilter<EmployeeDocument>,
  ): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findOne(where);
    } catch (error) {
      throw error;
    }
  }

  /** Employees matching a condition as plain objects, with only the given fields. */
  async findMany(
    where: QueryFilter<EmployeeDocument>,
    attributes: string = '',
  ): Promise<any[]> {
    return this.employeeModel.find(where).select(attributes).lean();
  }

  /** The ids of the employees matching a manager condition. */
  async findIds(where: QueryFilter<EmployeeDocument>): Promise<string[]> {
    const employees = await this.employeeModel.find(where).select('_id');
    return employees.map((employee) => String(employee._id));
  }

  /**
   * @Responsibility: Repo to retrieve an employee by user-entered employee ID
   *
   * @param employeeId - Employee identity string (e.g. 'FHR0001')
   * @returns {Promise<EmployeeDocument | null>}
   */
  async findByEmployeeId(employeeId: string): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findOne({ employeeId });
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve an employee by Mongo document ID
   *
   * @param id - Mongo ObjectId (invite/onboarding reference)
   * @returns {Promise<EmployeeDocument | null>}
   */
  async findById(id: string): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findById(id);
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve an employee by email address
   *
   * @param email - Employee email (lowercased)
   * @returns {Promise<EmployeeDocument | null>}
   */
  async findByEmail(email: string): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findOne({ email });
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve an employee by email address, including
   * the password field (which is hidden from queries by default)
   *
   * @param email - Employee email (lowercased)
   * @returns {Promise<EmployeeDocument | null>}
   */
  async findByEmailWithPassword(
    email: string,
  ): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findOne({ email }).select('+password');
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Mark the employee's welcome message as sent. Returns false
   * when it was already marked, so two requests can't both send it.
   */
  async claimWelcomeMessage(id: string): Promise<boolean> {
    const result = await this.employeeModel.updateOne(
      { _id: id, welcomeMessageSentAt: null },
      { $set: { welcomeMessageSentAt: new Date() } },
    );
    return result.modifiedCount === 1;
  }

  /**
   * @Responsibility: Repo to update an existing employee by employee ID
   *
   * @param employeeId - Employee identity string
   * @param data - Fields to update
   * @returns {Promise<EmployeeDocument | null>}
   */
  async updateByEmployeeId(
    employeeId: string,
    data: Partial<Employee>,
  ): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findOneAndUpdate(
        { employeeId },
        { $set: data },
        { new: true },
      );
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to update an existing employee by Mongo document ID
   *
   * @param id - Mongo ObjectId (invite/onboarding reference)
   * @param data - Fields to update
   * @returns {Promise<EmployeeDocument | null>}
   */
  async updateById(
    id: string,
    data: Partial<Employee> | Record<string, any>,
  ): Promise<EmployeeDocument | null> {
    try {
      return await this.employeeModel.findByIdAndUpdate(
        id,
        { $set: data },
        { new: true },
      );
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to update an existing employee
   *
   * @param where - Generic
   * @param data - Fields to update
   * @returns {Promise<EmployeeDocument | null>}
   */
  async updateEmployee(
    where: PropDataInput,
    data: Partial<Employee> | Record<string, any>,
  ): Promise<void> {
    try {
      await this.employeeModel.findOneAndUpdate(where, data, {
        new: true,
      });
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve all employees belonging to an organization,
   * without pagination. Used to assemble the org chart hierarchy.
   *
   * @param organizationId - Organization id to scope the query to
   * @returns {Promise<EmployeeDocument[]>}
   */
  async findByOrganization(
    organizationId: string,
    attributes: string = '',
    excludeStatuses: EmployeeStatus[] = [],
  ): Promise<EmployeeDocument[]> {
    try {
      return await this.employeeModel
        .find({
          organizationId,
          ...(excludeStatuses.length
            ? { status: { $nin: excludeStatuses } }
            : {}),
        })
        .select(attributes)
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve employees in batches with search,
   * filters, sorting and pagination
   *
   * @param filters - Search and filter criteria
   * @param sort - Mongo sort specifier
   * @param page - 1-indexed page number
   * @param pageSize - Items per page
   * @returns {Promise<{ items: EmployeeDocument[]; total: number }>}
   */
  async paginatedQuery(
    filters: ListEmployeeFilters,
    sort: Record<string, 1 | -1>,
    page: number,
    pageSize: number,
  ): Promise<{ items: EmployeeDocument[]; total: number }> {
    try {
      const where = this.buildWhereClause(filters);
      const skip = (page - 1) * pageSize;

      const [items, total] = await Promise.all([
        this.employeeModel
          .find(where)
          .sort(sort)
          .skip(skip)
          .limit(pageSize)
          .select('-refreshTokens')
          .exec(),
        this.employeeModel.countDocuments(where).exec(),
      ]);

      return { items, total };
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve the distinct emails of employees belonging to
   * an organization that hold any of the given job title codes. Used to bridge
   * employee job titles onto auth users, which share no id with this collection.
   *
   * @param organizationId - Organization id to scope the query to
   * @param jobTitleCodes - The job title codes to match
   * @returns {Promise<string[]>}
   */
  async findEmailsByOrganizationJobTitleCodes(
    organizationId: string,
    jobTitleCode: string,
  ): Promise<string[]> {
    try {
      if (!jobTitleCode) {
        return [];
      }

      const emails = await this.employeeModel
        .find({ organizationId, jobTitleCode })
        .select('email')
        .lean()
        .exec();

      return [
        ...new Set(
          emails
            .map((employee) => employee.email)
            .filter((email): email is string => Boolean(email)),
        ),
      ];
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to retrieve employees belonging to any of the given
   * organizations that hold any of the given emails. Used to resolve job titles
   * onto auth users, which share no id with this collection.
   *
   * @param emails - The emails to match
   * @param organizationIds - The organizations to scope the query to
   * @returns {Promise<EmployeeDocument[]>}
   */
  async findByOrganizationEmails(
    emails: string[],
    organizationIds: string[],
  ): Promise<EmployeeDocument[]> {
    try {
      if (emails.length === 0 || organizationIds.length === 0) {
        return [];
      }
      return await this.employeeModel
        .find({
          email: { $in: emails },
          organizationId: { $in: organizationIds },
        })
        .select(
          'firstName lastName email avatarUrl jobTitleCode organizationId',
        )
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to unassign a supervisor from every employee of an
   * organization who reports to them
   *
   * @param supervisorId - The supervisor's user id
   * @param organizationId - The organization to scope the update to
   * @returns {Promise<void>}
   */
  async clearSupervisor(
    supervisorId: string,
    organizationId: string,
  ): Promise<void> {
    try {
      await this.employeeModel.updateMany(
        { supervisorId, organizationId },
        { $set: { supervisorId: null } },
      );
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to count the people who report to each supervisor.
   * Invited people may not have an organization until they accept.
   *
   * @returns The count by supervisor id; supervisors without reports are absent
   */
  async countReports(
    supervisorIds: string[],
    organizationId: string,
  ): Promise<Map<string, number>> {
    const counts = await this.employeeModel.aggregate<{
      _id: string;
      count: number;
    }>([
      {
        $match: {
          supervisorId: { $in: supervisorIds },
          organizationId: { $in: [organizationId, null] },
        },
      },
      { $group: { _id: '$supervisorId', count: { $sum: 1 } } },
    ]);
    return new Map(counts.map((item) => [item._id, item.count]));
  }

  /**
   * @Responsibility: Repo to hand everyone who reports to one supervisor to
   * another. The new supervisor, if among them, ends up with no supervisor.
   */
  async moveReports(
    fromId: string,
    to: { userId: string; email: string },
    organizationId: string,
  ): Promise<void> {
    const reports = {
      supervisorId: fromId,
      organizationId: { $in: [organizationId, null] },
    };
    await this.employeeModel.updateMany(
      { ...reports, email: to.email },
      { $set: { supervisorId: null } },
    );
    await this.employeeModel.updateMany(reports, {
      $set: { supervisorId: to.userId },
    });
  }

  /**
   * @Responsibility: Repo to build a Mongo filter query from list filters, combining
   * free-text search across name/email/employeeId with exact-match filters
   */
  private buildWhereClause(
    filters: ListEmployeeFilters,
  ): QueryFilter<EmployeeDocument> {
    const conditions: QueryFilter<EmployeeDocument>[] = [];
    const escape = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (filters.organizationId) {
      conditions.push({ organizationId: filters.organizationId });
    }

    if (filters.employeeIds) {
      conditions.push({ _id: { $in: filters.employeeIds } });
    }

    if (filters.search) {
      const regex = new RegExp(escape(filters.search), 'i');
      const or: QueryFilter<EmployeeDocument>[] = SEARCHABLE_FIELDS.map(
        (field) => ({ [field]: regex }),
      );

      // "Jane Smith" matches the first and last name together.
      const [first, ...rest] = filters.search.split(/\s+/);
      if (rest.length > 0) {
        or.push({
          firstName: new RegExp(escape(first), 'i'),
          lastName: new RegExp(escape(rest.join(' ')), 'i'),
        });
      }

      conditions.push({ $or: or });
    }

    if (filters.departmentCode) {
      conditions.push({ departmentCode: filters.departmentCode });
    }
    if (filters.jobTitleCode) {
      conditions.push({ jobTitleCode: filters.jobTitleCode });
    }
    if (filters.jobType) conditions.push({ jobType: filters.jobType });
    if (filters.status) {
      const onLeave = filters.onLeaveIds ?? [];
      if (filters.status === EmployeeStatus.ON_LEAVE) {
        // Only active people can be on leave; suspended etc. stay as they are.
        conditions.push({
          status: { $in: [EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE] },
          _id: { $in: onLeave },
        });
      } else if (filters.status === EmployeeStatus.ACTIVE) {
        conditions.push({
          status: { $in: [EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE] },
          _id: { $nin: onLeave },
        });
      } else {
        conditions.push({ status: filters.status });
      }
    }
    if (!filters.status && filters.excludeStatuses?.length) {
      conditions.push({ status: { $nin: filters.excludeStatuses } });
    }
    if (filters.location) {
      conditions.push({
        'homeAddress.state': new RegExp(`^${escape(filters.location)}$`, 'i'),
      });
    }
    if (filters.supervisorId) {
      conditions.push({ supervisorId: filters.supervisorId });
    }
    if (filters.lineManagerId) {
      conditions.push({ lineManagerId: filters.lineManagerId });
    }

    const where: QueryFilter<EmployeeDocument> =
      conditions.length > 0 ? { $and: conditions } : {};
    return where;
  }

  async deleteById(employeeId: string): Promise<void> {
    await this.employeeModel.deleteOne({ _id: employeeId }).exec();
  }
}
