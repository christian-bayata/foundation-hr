import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import {
  DevelopmentPlan,
  DevelopmentTemplate,
} from './development-plan.schema';
import { ImprovementPlan } from './improvement-plan.schema';

@Injectable()
export class ImprovementPlanRepository extends OrgRepository<ImprovementPlan> {
  constructor(@InjectModel(ImprovementPlan.name) model: any) {
    super(model);
  }
}

@Injectable()
export class DevelopmentPlanRepository extends OrgRepository<DevelopmentPlan> {
  constructor(@InjectModel(DevelopmentPlan.name) model: any) {
    super(model);
  }
}

@Injectable()
export class DevelopmentTemplateRepository extends OrgRepository<DevelopmentTemplate> {
  constructor(@InjectModel(DevelopmentTemplate.name) model: any) {
    super(model);
  }
}
