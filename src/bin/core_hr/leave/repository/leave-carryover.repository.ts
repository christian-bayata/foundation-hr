import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  LeaveCarryoverRecord,
  LeaveCarryoverRecordDocument,
} from '../entity/leave-carryover.schema';

@Injectable()
export class LeaveCarryoverRepository {
  constructor(
    @InjectModel(LeaveCarryoverRecord.name)
    private readonly model: Model<LeaveCarryoverRecordDocument>,
  ) {}

  async findForEmployees(
    organizationId: string,
    employeeIds: string[],
    maxYear: number,
  ): Promise<LeaveCarryoverRecord[]> {
    return this.model
      .find({
        organizationId,
        employeeId: { $in: employeeIds },
        year: { $lte: maxYear },
      })
      .lean()
      .exec();
  }

  /** Never overwrites: the first figure saved for a year is the one that stands. */
  async saveMissing(rows: LeaveCarryoverRecord[]): Promise<void> {
    if (rows.length === 0) return;
    await this.model.bulkWrite(
      rows.map((row) => ({
        updateOne: {
          filter: {
            organizationId: row.organizationId,
            employeeId: row.employeeId,
            year: row.year,
          },
          update: { $setOnInsert: row },
          upsert: true,
        },
      })),
    );
  }
}
