import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import {
  Competency,
  PerformanceSettings,
  QuestionSet,
} from './settings.schema';

@Injectable()
export class PerformanceSettingsRepository extends OrgRepository<PerformanceSettings> {
  constructor(@InjectModel(PerformanceSettings.name) model: any) {
    super(model);
  }

  async setSection(
    organizationId: string,
    section: string,
    value: unknown,
  ): Promise<void> {
    await this.model
      .updateOne(
        { organizationId },
        value === null
          ? { $unset: { [`sections.${section}`]: 1 } }
          : { $set: { [`sections.${section}`]: value } },
        { upsert: true },
      )
      .exec();
  }
}

@Injectable()
export class QuestionSetRepository extends OrgRepository<QuestionSet> {
  constructor(@InjectModel(QuestionSet.name) model: any) {
    super(model);
  }
}

@Injectable()
export class CompetencyRepository extends OrgRepository<Competency> {
  constructor(@InjectModel(Competency.name) model: any) {
    super(model);
  }
}
