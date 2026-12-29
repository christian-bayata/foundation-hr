import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import { ReportSchedule } from './report.schema';

@Injectable()
export class ReportScheduleRepository extends OrgRepository<ReportSchedule> {
  constructor(@InjectModel(ReportSchedule.name) model: any) {
    super(model);
  }
}
