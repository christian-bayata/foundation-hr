import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { RequestStatus } from '../enum/request-record.enum';
import {
  RequestRecord,
  RequestRecordDocument,
} from '../entity/request-record.schema';

type Where = QueryFilter<RequestRecordDocument>;

@Injectable()
export class RequestRecordRepository {
  constructor(
    @InjectModel(RequestRecord.name)
    private readonly model: Model<RequestRecordDocument>,
  ) {}

  create(data: Partial<RequestRecord>): Promise<RequestRecordDocument> {
    return this.model.create(data);
  }

  /** A new document that is not saved yet. */
  build(data: Partial<RequestRecord>): RequestRecordDocument {
    return new this.model(data);
  }

  findById(id: string): Promise<RequestRecordDocument | null> {
    return this.model.findById(id).exec();
  }

  findAll(where: Where, limit = 10000): Promise<RequestRecordDocument[]> {
    return this.model.find(where).sort({ createdAt: -1 }).limit(limit).exec();
  }

  /** Sent requests with something logged since a moment, for the activity feeds. */
  findWithActivitySince(
    organizationId: string,
    since: Date,
    employeeId?: string,
  ): Promise<RequestRecordDocument[]> {
    return this.model
      .find({
        organizationId,
        status: { $ne: RequestStatus.DRAFT },
        'activity.at': { $gte: since },
        ...(employeeId ? { employeeId } : {}),
      } as Where)
      .lean<RequestRecordDocument[]>()
      .exec();
  }

  count(where: Where): Promise<number> {
    return this.model.countDocuments(where).exec();
  }

  /** Saves a document changed in memory. */
  save(record: RequestRecordDocument): Promise<RequestRecordDocument> {
    return record.save();
  }

  deleteById(id: string): Promise<RequestRecordDocument | null> {
    return this.model.findByIdAndDelete(id).exec();
  }
}
