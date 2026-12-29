import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import { Appeal } from './appeal.schema';
import { Appraisal } from './appraisal.schema';

@Injectable()
export class AppraisalRepository extends OrgRepository<Appraisal> {
  constructor(@InjectModel(Appraisal.name) model: any) {
    super(model);
  }
}

@Injectable()
export class AppealRepository extends OrgRepository<Appeal> {
  constructor(@InjectModel(Appeal.name) model: any) {
    super(model);
  }
}
