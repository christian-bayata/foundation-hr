import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ApprovalRoute,
  ApprovalRouteDocument,
  RequestActivity,
  RequestActivityDocument,
  RequestCounter,
  RequestCounterDocument,
  RequestDocument,
  RequestDocumentDocument,
  RequestSettings,
  RequestSettingsDocument,
  RequestTypeConfig,
  RequestTypeConfigDocument,
  RequestViewLog,
  RequestViewLogDocument,
} from '../entity/request-flow.schema';

@Injectable()
export class ApprovalRouteRepository {
  constructor(
    @InjectModel(ApprovalRoute.name)
    private readonly model: Model<ApprovalRouteDocument>,
  ) {}

  /** The stored documents, including fields no longer in the schema. */
  async findRaw(organizationId: string): Promise<Record<string, any>[]> {
    return this.model.find({ organizationId } as any).lean().exec() as any;
  }

  async rewrite(
    id: unknown,
    set: Record<string, unknown>,
    unset: string[] = [],
  ): Promise<void> {
    await this.model.updateOne(
      { _id: id } as any,
      {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(unset.length
          ? { $unset: Object.fromEntries(unset.map((key) => [key, 1])) }
          : {}),
      } as any,
      { strict: false } as any,
    );
  }

  async create(data: Partial<ApprovalRoute>): Promise<ApprovalRouteDocument> {
    return this.model.create(data as any) as unknown as Promise<ApprovalRouteDocument>;
  }

  async findByOrganization(
    organizationId: string,
  ): Promise<ApprovalRouteDocument[]> {
    return this.model
      .find({ organizationId } as any)
      .sort({ name: 1 })
      .exec() as unknown as Promise<ApprovalRouteDocument[]>;
  }

  async findById(
    organizationId: string,
    routeId: string,
  ): Promise<ApprovalRouteDocument | null> {
    return this.model
      .findOne({ _id: routeId, organizationId } as any)
      .exec() as unknown as Promise<ApprovalRouteDocument | null>;
  }

  async findByName(
    organizationId: string,
    name: string,
  ): Promise<ApprovalRouteDocument | null> {
    return this.model
      .findOne({ organizationId, name } as any)
      .exec() as unknown as Promise<ApprovalRouteDocument | null>;
  }

  async updateById(
    organizationId: string,
    routeId: string,
    data: Partial<ApprovalRoute>,
  ): Promise<ApprovalRouteDocument | null> {
    return this.model
      .findOneAndUpdate(
        { _id: routeId, organizationId } as any,
        { $set: data },
        { new: true },
      )
      .exec() as unknown as Promise<ApprovalRouteDocument | null>;
  }

  async deleteById(organizationId: string, routeId: string): Promise<void> {
    await this.model.deleteOne({ _id: routeId, organizationId } as any).exec();
  }
}

@Injectable()
export class RequestActivityRepository {
  constructor(
    @InjectModel(RequestActivity.name)
    private readonly model: Model<RequestActivityDocument>,
  ) {}

  async create(data: Partial<RequestActivity>): Promise<RequestActivityDocument> {
    return this.model.create(data as any) as unknown as Promise<RequestActivityDocument>;
  }

  async findByRequest(
    requestId: string,
    type?: string,
  ): Promise<RequestActivityDocument[]> {
    const filter: Record<string, unknown> = { requestId };
    if (type) filter.type = type;
    return this.model
      .find(filter as any)
      .sort({ createdAt: -1 })
      .exec() as unknown as Promise<RequestActivityDocument[]>;
  }
}

@Injectable()
export class RequestDocumentRepository {
  constructor(
    @InjectModel(RequestDocument.name)
    private readonly model: Model<RequestDocumentDocument>,
  ) {}

  async create(data: Partial<RequestDocument>): Promise<RequestDocumentDocument> {
    return this.model.create(data as any) as unknown as Promise<RequestDocumentDocument>;
  }

  async findByRequest(requestId: string): Promise<RequestDocumentDocument[]> {
    return this.model.find({ requestId } as any).sort({ createdAt: -1 }).exec() as unknown as Promise<RequestDocumentDocument[]>;
  }

  async findById(documentId: string): Promise<RequestDocumentDocument | null> {
    return this.model.findById(documentId).exec() as unknown as Promise<RequestDocumentDocument | null>;
  }

  async updateById(
    documentId: string,
    data: Partial<RequestDocument>,
  ): Promise<RequestDocumentDocument | null> {
    return this.model
      .findByIdAndUpdate(documentId, { $set: data }, { new: true })
      .exec() as unknown as Promise<RequestDocumentDocument | null>;
  }
}

@Injectable()
export class RequestViewLogRepository {
  constructor(
    @InjectModel(RequestViewLog.name)
    private readonly model: Model<RequestViewLogDocument>,
  ) {}

  async create(data: Partial<RequestViewLog>): Promise<RequestViewLogDocument> {
    return this.model.create(data as any) as unknown as Promise<RequestViewLogDocument>;
  }

  async findByRequest(
    requestId: string,
  ): Promise<RequestViewLogDocument[]> {
    return this.model
      .find({ requestId } as any)
      .sort({ createdAt: -1 })
      .exec() as unknown as Promise<RequestViewLogDocument[]>;
  }
}

@Injectable()
export class RequestTypeConfigRepository {
  constructor(
    @InjectModel(RequestTypeConfig.name)
    private readonly model: Model<RequestTypeConfigDocument>,
  ) {}

  /** The stored documents, including fields no longer in the schema. */
  async findRaw(organizationId: string): Promise<Record<string, any>[]> {
    return this.model.find({ organizationId } as any).lean().exec() as any;
  }

  async rewrite(
    id: unknown,
    set: Record<string, unknown>,
    unset: string[] = [],
  ): Promise<void> {
    await this.model.updateOne(
      { _id: id } as any,
      {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(unset.length
          ? { $unset: Object.fromEntries(unset.map((key) => [key, 1])) }
          : {}),
      } as any,
      { strict: false } as any,
    );
  }

  async findByOrganization(
    organizationId: string,
  ): Promise<RequestTypeConfigDocument[]> {
    return this.model.find({ organizationId } as any).sort({ type: 1 }).exec() as unknown as Promise<RequestTypeConfigDocument[]>;
  }

  async findByType(
    organizationId: string,
    type: string,
  ): Promise<RequestTypeConfigDocument | null> {
    return this.model.findOne({ organizationId, type } as any).exec() as unknown as Promise<RequestTypeConfigDocument | null>;
  }

  async findById(
    organizationId: string,
    id: string,
  ): Promise<RequestTypeConfigDocument | null> {
    return this.model.findOne({ organizationId, _id: id } as any).exec() as unknown as Promise<RequestTypeConfigDocument | null>;
  }

  async upsert(
    organizationId: string,
    type: string,
    data: Partial<RequestTypeConfig>,
  ): Promise<RequestTypeConfigDocument> {
    return this.model
      .findOneAndUpdate(
        { organizationId, type } as any,
        { $set: data, $setOnInsert: { organizationId, type } },
        { new: true, upsert: true },
      )
      .exec() as unknown as Promise<RequestTypeConfigDocument>;
  }

  async deleteByType(organizationId: string, type: string): Promise<void> {
    await this.model.deleteOne({ organizationId, type } as any).exec();
  }
}

@Injectable()
export class RequestSettingsRepository {
  constructor(
    @InjectModel(RequestSettings.name)
    private readonly model: Model<RequestSettingsDocument>,
  ) {}

  /** The stored documents, including fields no longer in the schema. */
  async findRaw(organizationId: string): Promise<Record<string, any>[]> {
    return this.model.find({ organizationId } as any).lean().exec() as any;
  }

  async rewrite(
    id: unknown,
    set: Record<string, unknown>,
    unset: string[] = [],
  ): Promise<void> {
    await this.model.updateOne(
      { _id: id } as any,
      {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(unset.length
          ? { $unset: Object.fromEntries(unset.map((key) => [key, 1])) }
          : {}),
      } as any,
      { strict: false } as any,
    );
  }

  async ensure(organizationId: string): Promise<RequestSettingsDocument> {
    const existing = await this.model.findOne({ organizationId } as any).exec();
    if (existing) return existing as unknown as RequestSettingsDocument;
    return this.model.create({ organizationId }) as unknown as Promise<RequestSettingsDocument>;
  }

  async update(
    organizationId: string,
    data: Record<string, unknown>,
  ): Promise<RequestSettingsDocument> {
    return this.model
      .findOneAndUpdate(
        { organizationId } as any,
        { $set: data },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec() as unknown as Promise<RequestSettingsDocument>;
  }
}

@Injectable()
export class RequestCounterRepository {
  constructor(
    @InjectModel(RequestCounter.name)
    private readonly model: Model<RequestCounterDocument>,
  ) {}

  async next(organizationId: string, prefix = 'RQ'): Promise<string> {
    const counter = (await this.model
      .findOneAndUpdate(
        { organizationId, prefix } as any,
        { $inc: { sequence: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      )
      .exec()) as RequestCounterDocument | null;

    return `${prefix}-${String(counter?.sequence ?? 1).padStart(3, '0')}`;
  }
}
