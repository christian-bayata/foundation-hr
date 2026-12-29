import { isValidObjectId, Model } from 'mongoose';

export type Stored<T> = T & { _id: any; createdAt: Date; updatedAt: Date };
type Where = Record<string, any>;
interface FindOptions {
  sort?: Record<string, 1 | -1>;
  select?: string;
  skip?: number;
  limit?: number;
}

/**
 * Data access for performance records. Every method takes the organization, so
 * a query cannot reach another tenant's data by leaving it out.
 */
export abstract class OrgRepository<T extends { organizationId: string }> {
  protected constructor(protected readonly model: Model<any>) {}

  private scope(organizationId: string, where: Where): Where {
    return { ...where, organizationId };
  }

  async find(
    organizationId: string,
    where: Where = {},
    options: FindOptions = {},
  ): Promise<Stored<T>[]> {
    const query = this.model.find(this.scope(organizationId, where));
    if (options.sort) query.sort(options.sort);
    if (options.select) query.select(options.select);
    if (options.skip) query.skip(options.skip);
    if (options.limit) query.limit(options.limit);
    return (await query.lean().exec()) as Stored<T>[];
  }

  async findOne(
    organizationId: string,
    where: Where,
    sort?: Record<string, 1 | -1>,
  ): Promise<Stored<T> | null> {
    const query = this.model.findOne(this.scope(organizationId, where));
    if (sort) query.sort(sort);
    return (await query.lean().exec()) as Stored<T> | null;
  }

  async findById(
    organizationId: string,
    id: string,
  ): Promise<Stored<T> | null> {
    return isValidObjectId(id)
      ? this.findOne(organizationId, { _id: id })
      : null;
  }

  count(organizationId: string, where: Where = {}): Promise<number> {
    return this.model.countDocuments(this.scope(organizationId, where)).exec();
  }

  async create(organizationId: string, data: Partial<T>): Promise<Stored<T>> {
    const doc = await this.model.create({ ...data, organizationId });
    return doc.toObject() as Stored<T>;
  }

  async createMany(
    organizationId: string,
    rows: Partial<T>[],
  ): Promise<Stored<T>[]> {
    if (!rows.length) return [];
    const docs = await this.model.insertMany(
      rows.map((row) => ({ ...row, organizationId })),
    );
    return docs.map((doc: any) => doc.toObject()) as Stored<T>[];
  }

  /**
   * Updates one record when it still matches `where`, and returns it. Null
   * means nothing matched, which is how a lost race shows up.
   */
  async update(
    organizationId: string,
    where: Where,
    change: Where,
  ): Promise<Stored<T> | null> {
    if (
      '_id' in where &&
      typeof where._id === 'string' &&
      !isValidObjectId(where._id)
    )
      return null;
    const update = Object.keys(change).some((key) => key.startsWith('$'))
      ? change
      : { $set: change };
    return (await this.model
      .findOneAndUpdate(this.scope(organizationId, where), update, {
        returnDocument: 'after',
        runValidators: true,
      })
      .lean()
      .exec()) as Stored<T> | null;
  }

  async updateMany(
    organizationId: string,
    where: Where,
    change: Where,
  ): Promise<number> {
    const result = await this.model
      .updateMany(this.scope(organizationId, where), change)
      .exec();
    return result.modifiedCount;
  }

  async remove(organizationId: string, where: Where): Promise<number> {
    const result = await this.model
      .deleteMany(this.scope(organizationId, where))
      .exec();
    return result.deletedCount;
  }

  /** For background jobs only, which run across every organization. */
  async findAcrossOrganizations(where: Where): Promise<Stored<T>[]> {
    return (await this.model.find(where).lean().exec()) as Stored<T>[];
  }
}

export const isDuplicateKey = (error: unknown): boolean =>
  (error as { code?: number })?.code === 11000;
