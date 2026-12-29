import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OrgRepository } from '../shared/repository/org.repository';
import { BandMove, CalibrationSession, Discussion } from './session.schema';

@Injectable()
export class SessionRepository extends OrgRepository<CalibrationSession> {
  constructor(@InjectModel(CalibrationSession.name) model: any) {
    super(model);
  }
}

@Injectable()
export class DiscussionRepository extends OrgRepository<Discussion> {
  constructor(@InjectModel(Discussion.name) model: any) {
    super(model);
  }
}

@Injectable()
export class BandMoveRepository extends OrgRepository<BandMove> {
  constructor(@InjectModel(BandMove.name) model: any) {
    super(model);
  }
}
