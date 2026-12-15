import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  EmployeeChange,
  EmployeeChangeDocument,
} from '../entity/employee-change.schema';
import { EmployeeChangeType } from '../enum/employee-change.enum';

@Injectable()
export class EmployeeChangeRepository {
  constructor(
    @InjectModel(EmployeeChange.name)
    private readonly model: Model<EmployeeChangeDocument>,
  ) {}

  create(data: Partial<EmployeeChange>): Promise<EmployeeChangeDocument> {
    return this.model.create(data);
  }

  /** Changes logged for an organization since a moment, newest first. */
  findSince(
    organizationId: string,
    since: Date,
    employeeId?: string,
  ): Promise<EmployeeChange[]> {
    return this.model
      .find({
        organizationId,
        createdAt: { $gte: since },
        ...(employeeId ? { employeeId } : {}),
      })
      .sort({ createdAt: -1 })
      .lean<EmployeeChange[]>()
      .exec();
  }

  /** Every change logged for one employee, newest first. */
  findByEmployee(
    organizationId: string,
    employeeId: string,
    type?: EmployeeChangeType,
  ): Promise<EmployeeChange[]> {
    return this.model
      .find({ organizationId, employeeId, ...(type ? { type } : {}) })
      .sort({ createdAt: -1 })
      .lean<EmployeeChange[]>()
      .exec();
  }

  /** The effective date of the employee's latest promotion, or null. */
  async latestPromotionDate(employeeId: string): Promise<string | null> {
    const latest = await this.model
      .findOne({ employeeId, type: EmployeeChangeType.PROMOTION })
      .sort({ effectiveDate: -1, createdAt: -1 })
      .select('effectiveDate')
      .lean<{ effectiveDate: string }>()
      .exec();
    return latest?.effectiveDate ?? null;
  }
}
