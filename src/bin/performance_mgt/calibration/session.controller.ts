import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { activityQueryKeys } from '../shared/activity/activity.service';
import { created, ok } from '../shared/util/respond';
import { idQuery, reasonBody, valid } from '../shared/util/validation';
import { SessionService } from './session.service';
import {
  addSessionBody,
  appraisalInSession,
  declineBody,
  departmentNoteBody,
  discussQuery,
  distributionQuery,
  exportSessionQuery,
  finaliseBody,
  keepBody,
  listSessionsQuery,
  moveQuery,
  noteBody,
  participantsQuery,
  proposeBody,
  raiseBody,
  sessionQuery,
  updateSessionBody,
} from './session.validation';

const bySession = valid(sessionQuery);
const byPerson = valid(appraisalInSession);
const byMove = valid(moveQuery);

@Controller('performance-management/calibration/sessions')
@PerformanceRoute()
export class CalibrationController {
  constructor(private readonly sessions: SessionService) {}

  @Get('all')
  list(
    @CurrentActor() actor: Actor,
    @Query(valid(listSessionsQuery)) query: any,
  ) {
    return ok(
      'Calibration sessions retrieved',
      this.sessions.list(actor, query),
    );
  }

  @Get('retrieve')
  retrieve(@CurrentActor() actor: Actor, @Query(bySession) query: any) {
    return ok(
      'Calibration session retrieved',
      this.sessions.retrieve(actor, query.sessionId),
    );
  }

  @Post('add')
  @AdminOnly()
  add(@CurrentActor() actor: Actor, @Body(valid(addSessionBody)) body: any) {
    return created(
      'Calibration session created',
      this.sessions.add(actor, body),
    );
  }

  @Patch('update')
  @AdminOnly()
  update(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(updateSessionBody)) body: any,
  ) {
    return ok(
      'Calibration session updated',
      this.sessions.update(actor, query.sessionId, body),
    );
  }

  @Patch('start')
  start(@CurrentActor() actor: Actor, @Query(bySession) query: any) {
    return ok(
      'Calibration session started',
      this.sessions.start(actor, query.sessionId),
    );
  }

  @Patch('finalise')
  finalise(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(finaliseBody)) body: any,
  ) {
    return ok(
      'Calibration session finalised',
      this.sessions.finalise(actor, query.sessionId, body.guideNote),
    );
  }

  @Patch('send-for-sign-off')
  send(@CurrentActor() actor: Actor, @Query(bySession) query: any) {
    return ok(
      'Sent for sign-off',
      this.sessions.sendForSignOff(actor, query.sessionId),
    );
  }

  @Patch('reopen')
  @AdminOnly()
  reopen(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(reasonBody())) body: any,
  ) {
    return ok(
      'Calibration session reopened',
      this.sessions.reopen(actor, query.sessionId, body.reason),
    );
  }

  @Get('board')
  board(@CurrentActor() actor: Actor, @Query(bySession) query: any) {
    return ok(
      'Calibration board retrieved',
      this.sessions.board(actor, query.sessionId),
    );
  }

  @Get('participants/all')
  participants(
    @CurrentActor() actor: Actor,
    @Query(valid(participantsQuery)) query: any,
  ) {
    return ok(
      'Session participants retrieved',
      this.sessions.participants(actor, query),
    );
  }

  @Get('distribution')
  distribution(
    @CurrentActor() actor: Actor,
    @Query(valid(distributionQuery)) query: any,
  ) {
    return ok(
      'Rating distribution retrieved',
      this.sessions.distribution(actor, query.sessionId, query.by),
    );
  }

  @Get('to-discuss/all')
  toDiscuss(
    @CurrentActor() actor: Actor,
    @Query(valid(discussQuery)) query: any,
  ) {
    return ok(
      'People to discuss retrieved',
      this.sessions.listDiscussion(actor, query),
    );
  }

  @Post('to-discuss/raise')
  raise(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(raiseBody)) body: any,
  ) {
    return created(
      'Raised for discussion',
      this.sessions.raise(actor, query.sessionId, body),
    );
  }

  @Post('to-discuss/notes/add')
  addNote(
    @CurrentActor() actor: Actor,
    @Query(byPerson) query: any,
    @Body(valid(noteBody)) body: any,
  ) {
    return created(
      'Note added',
      this.sessions.addNote(
        actor,
        query.sessionId,
        query.appraisalId,
        body.text,
      ),
    );
  }

  @Patch('to-discuss/keep')
  keep(
    @CurrentActor() actor: Actor,
    @Query(byPerson) query: any,
    @Body(valid(keepBody)) body: any,
  ) {
    return ok(
      'Rating kept',
      this.sessions.keep(actor, query.sessionId, query.appraisalId, body.note),
    );
  }

  @Patch('to-discuss/defer')
  defer(@CurrentActor() actor: Actor, @Query(byPerson) query: any) {
    return ok(
      'Left for later',
      this.sessions.defer(actor, query.sessionId, query.appraisalId),
    );
  }

  @Post('moves/propose')
  propose(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(proposeBody)) body: any,
  ) {
    return created(
      'Move proposed',
      this.sessions.propose(actor, query.sessionId, body),
    );
  }

  @Patch('moves/confirm')
  confirm(@CurrentActor() actor: Actor, @Query(byMove) query: any) {
    return ok(
      'Move confirmed',
      this.sessions.confirm(actor, query.sessionId, query.moveId),
    );
  }

  @Patch('moves/decline')
  decline(
    @CurrentActor() actor: Actor,
    @Query(byMove) query: any,
    @Body(valid(declineBody)) body: any,
  ) {
    return ok(
      'Move declined',
      this.sessions.decline(actor, query.sessionId, query.moveId, body.reason),
    );
  }

  @Patch('moves/withdraw')
  withdraw(@CurrentActor() actor: Actor, @Query(byMove) query: any) {
    return ok(
      'Move withdrawn',
      this.sessions.withdraw(actor, query.sessionId, query.moveId),
    );
  }

  @Patch('department-note')
  departmentNote(
    @CurrentActor() actor: Actor,
    @Query(bySession) query: any,
    @Body(valid(departmentNoteBody)) body: any,
  ) {
    return ok(
      'Department note sent',
      this.sessions.setDepartmentNote(actor, query.sessionId, body.text),
    );
  }

  @Get('export')
  export(
    @CurrentActor() actor: Actor,
    @Query(valid(exportSessionQuery)) query: any,
  ) {
    return ok(
      'Calibration session exported',
      this.sessions.export(actor, query.sessionId, query),
    );
  }

  @Get('activity')
  activity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('sessionId', activityQueryKeys))) query: any,
  ) {
    return ok(
      'Session activity retrieved',
      this.sessions.listActivity(actor, query),
    );
  }
}
