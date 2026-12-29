import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { activityQueryKeys } from '../shared/activity/activity.service';
import { created, ok } from '../shared/util/respond';
import {
  idQuery,
  objectId,
  query as querySchema,
  reasonBody,
  valid,
} from '../shared/util/validation';
import { CycleService } from './cycle.service';
import {
  addCycleBody,
  assignReviewersBody,
  cancelCycleBody,
  cycleQuery,
  duplicateCycleBody,
  exportCycleQuery,
  listCyclesQuery,
  messageBody,
  participantsQuery,
  previewParticipantsBody,
  sendReminderBody,
  updateCycleBody,
  updateParticipantsBody,
  updateStagesBody,
} from './cycle.validation';

const byCycle = valid(cycleQuery);

@Controller('performance-management/overview')
@PerformanceRoute()
@AdminOnly()
export class PerformanceOverviewController {
  constructor(private readonly cycles: CycleService) {}

  @Get('retrieve')
  retrieve(
    @CurrentActor() actor: Actor,
    @Query(valid(querySchema({ cycleId: objectId() }))) query: any,
  ) {
    return ok(
      'Performance overview retrieved',
      this.cycles.overview(actor, query.cycleId),
    );
  }
}

@Controller('performance-management/cycles')
@PerformanceRoute()
export class CycleController {
  constructor(private readonly cycles: CycleService) {}

  @Get('all')
  list(
    @CurrentActor() actor: Actor,
    @Query(valid(listCyclesQuery)) query: any,
  ) {
    return ok('Cycles retrieved', this.cycles.list(actor, query));
  }

  @Get('retrieve')
  @AdminOnly()
  retrieve(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Cycle retrieved', this.cycles.retrieve(actor, query.cycleId));
  }

  @Post('add')
  @AdminOnly()
  add(@CurrentActor() actor: Actor, @Body(valid(addCycleBody)) body: any) {
    return created('Cycle created as a draft', this.cycles.add(actor, body));
  }

  @Patch('update')
  @AdminOnly()
  update(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(updateCycleBody)) body: any,
  ) {
    return ok('Cycle updated', this.cycles.update(actor, query.cycleId, body));
  }

  @Patch('publish')
  @AdminOnly()
  publish(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Cycle published', this.cycles.publish(actor, query.cycleId));
  }

  @Patch('pause')
  @AdminOnly()
  pause(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(reasonBody())) body: any,
  ) {
    return ok(
      'Cycle paused',
      this.cycles.pause(actor, query.cycleId, body.reason),
    );
  }

  @Patch('resume')
  @AdminOnly()
  resume(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Cycle resumed', this.cycles.resume(actor, query.cycleId));
  }

  @Post('duplicate')
  @AdminOnly()
  duplicate(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(duplicateCycleBody)) body: any,
  ) {
    return created(
      'Cycle duplicated as a draft',
      this.cycles.duplicate(actor, query.cycleId, body),
    );
  }

  @Patch('archive')
  @AdminOnly()
  archive(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Cycle archived', this.cycles.archive(actor, query.cycleId));
  }

  @Patch('restore')
  @AdminOnly()
  restore(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Cycle restored', this.cycles.restore(actor, query.cycleId));
  }

  @Patch('cancel')
  @AdminOnly()
  cancel(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(cancelCycleBody)) body: any,
  ) {
    return ok(
      'Cycle cancelled',
      this.cycles.cancel(actor, query.cycleId, body),
    );
  }

  @Get('export')
  @AdminOnly()
  export(
    @CurrentActor() actor: Actor,
    @Query(valid(exportCycleQuery)) query: any,
  ) {
    return ok(
      'Cycle exported',
      this.cycles.export(actor, query.cycleId, query),
    );
  }

  @Get('stages/retrieve')
  @AdminOnly()
  stages(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok('Stages retrieved', this.cycles.listStages(actor, query.cycleId));
  }

  @Patch('stages/update')
  @AdminOnly()
  updateStages(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(updateStagesBody)) body: any,
  ) {
    return ok(
      'Stages updated',
      this.cycles.updateStages(actor, query.cycleId, body.stages),
    );
  }

  @Get('participants/all')
  @AdminOnly()
  participants(
    @CurrentActor() actor: Actor,
    @Query(valid(participantsQuery)) query: any,
  ) {
    return ok(
      'Participants retrieved',
      this.cycles.listParticipants(actor, query),
    );
  }

  @Post('participants/preview')
  @HttpCode(200)
  @AdminOnly()
  previewParticipants(
    @CurrentActor() actor: Actor,
    @Body(valid(previewParticipantsBody)) body: any,
  ) {
    return ok(
      'Participants previewed',
      this.cycles.previewParticipants(actor, body),
    );
  }

  @Patch('participants/update')
  @AdminOnly()
  updateParticipants(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(updateParticipantsBody)) body: any,
  ) {
    return ok(
      'Participants updated',
      this.cycles.updateParticipants(actor, query.cycleId, body),
    );
  }

  @Get('second-reviewers/missing')
  @AdminOnly()
  missingReviewers(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Missing second reviewers retrieved',
      this.cycles.missingReviewers(actor, query.cycleId),
    );
  }

  @Patch('second-reviewers/assign')
  @AdminOnly()
  assignReviewers(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(assignReviewersBody)) body: any,
  ) {
    return ok(
      'Second reviewers assigned',
      this.cycles.assignReviewers(actor, query.cycleId, body.assignments),
    );
  }

  @Get('reminders/preview')
  @AdminOnly()
  previewReminder(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Reminder previewed',
      this.cycles.previewReminder(actor, query.cycleId),
    );
  }

  @Post('reminders/send')
  @HttpCode(200)
  @AdminOnly()
  sendReminder(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(sendReminderBody)) body: any,
  ) {
    return ok(
      'Reminder sent',
      this.cycles.sendReminder(actor, query.cycleId, body),
    );
  }

  @Post('message')
  @HttpCode(200)
  @AdminOnly()
  message(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(messageBody)) body: any,
  ) {
    return ok('Message sent', this.cycles.message(actor, query.cycleId, body));
  }

  @Get('activity')
  @AdminOnly()
  listActivity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('cycleId', activityQueryKeys))) query: any,
  ) {
    return ok(
      'Cycle activity retrieved',
      this.cycles.listActivity(actor, query),
    );
  }
}
