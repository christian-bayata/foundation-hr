import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { AnyBulkWriteOperation, Model } from 'mongoose';
import {
  OrganizationDepartment,
  OrganizationDepartmentDocument,
} from '../entity/organization-department.schema';
import { PropDataInput } from '../../../../common/util/util.interface';

@Injectable()
export class OrganizationDepartmentRepository {
  constructor(
    @InjectModel(OrganizationDepartment.name)
    private readonly organizationDepartmentModel: Model<OrganizationDepartmentDocument>,
  ) {}

  /**
   * @Responsibility: Repo to retrieve all departments belonging to an organization
   *
   * @param organizationId - Organization id to scope the query to
   * @param attributes - Optional projection string
   * @returns {Promise<OrganizationDepartmentDocument[]>}
   */
  async findByOrganization(
    organizationId: string,
    attributes: string = '',
    search: string = '',
  ): Promise<OrganizationDepartmentDocument[]> {
    try {
      const query = {
        organizationId,
        ...(search && {
          $or: [{ name: new RegExp(search, 'i') }],
        }),
      };
      return await this.organizationDepartmentModel
        .find(query)
        .select(attributes)
        .lean()
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Reconcile an organization's departments to match the full
   * submitted list. Departments that share an id with an existing record keep
   * their document id so external references stay stable; records whose id is
   * absent from the list are removed.
   *
   * @param organizationId - Organization id to scope the sync to
   * @param departments - The reconciled department documents to persist
   * @returns {Promise<void>}
   */
  async synchronizeDepartments(
    organizationId: string,
    departments: OrganizationDepartment[],
  ): Promise<void> {
    try {
      const incomingCodes = departments.map((department) => department.code);
      const operations: AnyBulkWriteOperation<OrganizationDepartmentDocument>[] =
        departments.map((department) => ({
          updateOne: {
            filter: { _id: department._id, organizationId },
            update: {
              $set: {
                code: department.code,
                name: department.name,
                headOfDepartmentId: department.headOfDepartmentId ?? null,
                parentDepartmentId: department.parentDepartmentId ?? null,
              },
              $setOnInsert: {
                organizationId,
              },
            },
            upsert: true,
          },
        }));

      operations.push({
        deleteMany: {
          filter: { organizationId, code: { $nin: incomingCodes } },
        },
      });

      await this.organizationDepartmentModel.bulkWrite(operations);
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Alias for synchronizeDepartments — replaces the full
   * departments list for an organization. Kept for backwards compatibility
   * with callers that use the `replaceDepartments` naming.
   */
  async replaceDepartments(
    organizationId: string,
    departments: OrganizationDepartment[],
  ): Promise<void> {
    return this.synchronizeDepartments(organizationId, departments);
  }

  /**
   * @Responsibility: Retrieve a single department by its unique code within an
   * organization.
   *
   * @param organizationId - Organization id to scope the query to
   * @param code - The unique department code to match
   * @returns {Promise<OrganizationDepartmentDocument | null>}
   */
  async findByCode(
    organizationId: string,
    code: string,
  ): Promise<OrganizationDepartmentDocument | null> {
    try {
      return await this.organizationDepartmentModel
        .findOne({ organizationId, code })
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Update a single department matched by its unique code
   * within an organization. Only the fields present in the update are applied.
   *
   * @param organizationId - Organization id to scope the update to
   * @param code - The unique department code to match
   * @param update - The partial update to apply
   * @returns {Promise<OrganizationDepartmentDocument | null>}
   */
  async updateByCode(
    organizationId: string,
    code: string,
    update: Partial<OrganizationDepartment>,
  ): Promise<OrganizationDepartmentDocument | null> {
    try {
      return await this.organizationDepartmentModel
        .findOneAndUpdate(
          { organizationId, code },
          { $set: update },
          { new: true },
        )
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Update a single department generically
   * within an organization. Only the fields present in the update are applied.
   *
   * @param organizationId - Organization id to scope the update to
   * @param code - The unique department code to match
   * @param update - The partial update to apply
   * @returns {Promise<OrganizationDepartmentDocument | null>}
   */
  async updateOrgDept(
    where: PropDataInput,
    data: Partial<OrganizationDepartment>,
  ): Promise<void> {
    try {
      await this.organizationDepartmentModel
        .findOneAndUpdate(where, data, { new: true })
        .exec();
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Make someone the head of a department, or remove the head.
   * Applies only while the head is still the expected one, so two changes at
   * the same time cannot both succeed.
   *
   * @returns {Promise<boolean>} False when the head had already changed
   */
  async setHead(
    organizationId: string,
    departmentId: string,
    expectedHeadId: string | null,
    headId: string | null,
  ): Promise<boolean> {
    const result = await this.organizationDepartmentModel.updateOne(
      {
        _id: departmentId,
        organizationId,
        headOfDepartmentId: expectedHeadId,
      },
      { $set: { headOfDepartmentId: headId } },
    );
    return result.matchedCount > 0;
  }

  /** Removes someone as head of every department, except the given one. */
  async clearHead(
    organizationId: string,
    headId: string,
    exceptDepartmentId?: string,
  ): Promise<void> {
    await this.organizationDepartmentModel.updateMany(
      {
        organizationId,
        headOfDepartmentId: headId,
        ...(exceptDepartmentId ? { _id: { $ne: exceptDepartmentId } } : {}),
      },
      { $set: { headOfDepartmentId: null } },
    );
  }

  /** Every department that names a head, across all organizations. */
  async findWithHead(): Promise<OrganizationDepartmentDocument[]> {
    return this.organizationDepartmentModel
      .find({ headOfDepartmentId: { $ne: null } })
      .lean()
      .exec() as unknown as Promise<OrganizationDepartmentDocument[]>;
  }

  /**
   * @Responsibility: Create one or more new department documents additively
   * without reconciling/deleting existing departments. Used by the Add
   * Department feature.
   *
   * @param departments - The department documents to insert
   * @returns {Promise<OrganizationDepartmentDocument[]>}
   */
  async createMany(
    departments: OrganizationDepartment[],
  ): Promise<OrganizationDepartmentDocument[]> {
    try {
      if (departments.length === 0) return [];
      return (await this.organizationDepartmentModel.insertMany(departments, {
        ordered: true,
      })) as OrganizationDepartmentDocument[];
    } catch (error) {
      throw error;
    }
  }

  async create(
    department: OrganizationDepartment,
  ): Promise<OrganizationDepartmentDocument> {
    try {
      const created = await this.organizationDepartmentModel.create(department);
      return created as OrganizationDepartmentDocument;
    } catch (error) {
      throw error;
    }
  }

  /**
   * @Responsibility: Repo to delete an organization by its code
   *
   * @param organizationId - The organization's id
   * @param code - The organization's code
   * @returns {Promise<void>}
   */
  async deleteOrgDepartment(where: PropDataInput): Promise<void> {
    try {
      await this.organizationDepartmentModel.findOneAndDelete(where);
    } catch (error) {
      throw error;
    }
  }
}
