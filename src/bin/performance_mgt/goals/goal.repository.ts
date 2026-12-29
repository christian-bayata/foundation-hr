import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import { Goal, GoalCheckIn } from './goal.schema';

@Injectable()
export class GoalRepository extends OrgRepository<Goal> {
  constructor(@InjectModel(Goal.name) model: any) {
    super(model);
  }
}

@Injectable()
export class GoalCheckInRepository extends OrgRepository<GoalCheckIn> {
  constructor(@InjectModel(GoalCheckIn.name) model: any) {
    super(model);
  }
}
