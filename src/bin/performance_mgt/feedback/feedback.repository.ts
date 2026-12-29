import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import {
  Answer,
  FeedbackCycle,
  FeedbackRater,
  FeedbackResponse,
  FeedbackSubject,
} from './feedback.schema';

@Injectable()
export class FeedbackCycleRepository extends OrgRepository<FeedbackCycle> {
  constructor(@InjectModel(FeedbackCycle.name) model: any) {
    super(model);
  }
}

@Injectable()
export class FeedbackSubjectRepository extends OrgRepository<FeedbackSubject> {
  constructor(@InjectModel(FeedbackSubject.name) model: any) {
    super(model);
  }
}

@Injectable()
export class FeedbackRaterRepository extends OrgRepository<FeedbackRater> {
  constructor(@InjectModel(FeedbackRater.name) model: any) {
    super(model);
  }
}

@Injectable()
export class FeedbackResponseRepository extends OrgRepository<FeedbackResponse> {
  constructor(@InjectModel(FeedbackResponse.name) model: any) {
    super(model);
  }

  async write(
    organizationId: string,
    rater: {
      id: string;
      cycleId: string;
      subjectId: string;
      relationship: string;
    },
    answers: Answer[],
    submittedAt: Date | null,
  ): Promise<void> {
    const { id, ...about } = rater;
    await this.model
      .updateOne(
        { organizationId, raterId: id },
        { $set: { ...about, answers, submittedAt } },
        { upsert: true },
      )
      .exec();
  }
}
