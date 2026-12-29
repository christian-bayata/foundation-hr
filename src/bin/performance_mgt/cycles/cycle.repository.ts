import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import { Cycle } from './cycle.schema';

@Injectable()
export class CycleRepository extends OrgRepository<Cycle> {
  constructor(@InjectModel(Cycle.name) model: any) {
    super(model);
  }
}
