import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import {
  CalendarEvent,
  CalendarEventDocument,
} from '../entity/calendar-event.schema';

@Injectable()
export class CalendarEventRepository {
  constructor(
    @InjectModel(CalendarEvent.name)
    private readonly calendarEventModel: Model<CalendarEventDocument>,
  ) {}

  async create(data: Partial<CalendarEvent>): Promise<CalendarEventDocument> {
    return this.calendarEventModel.create(data);
  }

  async findById(
    organizationId: string,
    eventId: string,
  ): Promise<CalendarEventDocument | null> {
    if (!Types.ObjectId.isValid(eventId)) {
      return null;
    }

    return this.calendarEventModel.findOne({
      _id: eventId,
      organizationId,
    });
  }

  async updateById(
    eventId: string,
    data: Partial<CalendarEvent> | Record<string, unknown>,
  ): Promise<CalendarEventDocument | null> {
    return this.calendarEventModel.findByIdAndUpdate(
      eventId,
      { $set: data },
      { new: true },
    );
  }

  /** Changes only the caller's reply, so two replies never overwrite each other. */
  async setRsvp(
    eventId: string,
    inviteeIds: string[],
    rsvp: string,
  ): Promise<CalendarEventDocument | null> {
    return this.calendarEventModel.findByIdAndUpdate(
      eventId,
      { $set: { 'invitees.$[own].rsvp': rsvp } },
      { new: true, arrayFilters: [{ 'own.inviteeId': { $in: inviteeIds } }] },
    );
  }

  /**
   * Marks an occurrence as reminded. Returns false when another run got there
   * first or the meeting has since moved.
   */
  async claimReminder(
    eventId: string,
    startDateTime: Date,
    occurrenceStart: Date,
  ): Promise<boolean> {
    const result = await this.calendarEventModel.updateOne(
      {
        _id: eventId,
        startDateTime,
        reminderSentFor: { $ne: occurrenceStart },
      },
      { $set: { reminderSentFor: occurrenceStart } },
      { timestamps: false },
    );

    return result.modifiedCount === 1;
  }

  async deleteById(eventId: string): Promise<CalendarEventDocument | null> {
    return this.calendarEventModel.findByIdAndDelete(eventId).exec();
  }

  async findAll(
    where: QueryFilter<CalendarEventDocument>,
    sort: Record<string, 1 | -1>,
  ): Promise<CalendarEventDocument[]> {
    return this.calendarEventModel.find(where).sort(sort).exec();
  }
}
