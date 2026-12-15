import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ActivityLog, ActivityLogDocument } from './activity-log.schema';

@Injectable()
export class ActivityLogRepository {
  constructor(
    @InjectModel(ActivityLog.name)
    private readonly model: Model<ActivityLogDocument>,
  ) {}

  create(data: Partial<ActivityLog>): Promise<ActivityLogDocument> {
    return this.model.create(data);
  }

  /** Logged activities since a moment, optionally for one employee. */
  findSince(
    organizationId: string,
    since: Date,
    employeeId?: string,
  ): Promise<ActivityLog[]> {
    return this.model
      .find({
        organizationId,
        createdAt: { $gte: since },
        ...(employeeId ? { employeeId } : {}),
      })
      .sort({ createdAt: -1 })
      .lean<ActivityLog[]>()
      .exec();
  }
}
