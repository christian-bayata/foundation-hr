import { Body, Controller, Delete, Get, Post, Query } from '@nestjs/common';
import * as Joi from 'joi';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { created, ok } from '../shared/util/respond';
import {
  date,
  idQuery,
  objectId,
  oneOf,
  valid,
} from '../shared/util/validation';
import { FREQUENCIES, REPORTS } from './report.schema';
import { ReportService } from './report.service';

const byCycle = valid(idQuery('cycleId'));
const scheduleBody = Joi.object({
  report: oneOf(REPORTS).required(),
  cycleId: objectId().required(),
  frequency: oneOf(FREQUENCIES).required(),
  hour: Joi.number().valid(8, 12, 17).default(8),
  recipientIds: Joi.array()
    .items(objectId())
    .unique()
    .min(1)
    .max(20)
    .required(),
  stopOn: date().allow(null).default(null),
  stopWhenCycleCloses: Joi.boolean().default(true),
});

@Controller('performance-management/reports')
@PerformanceRoute()
@AdminOnly()
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  @Get('overview')
  overview(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Overview report retrieved',
      this.reports.retrieve(actor, 'overview', query.cycleId),
    );
  }

  @Get('calibration')
  calibration(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Calibration report retrieved',
      this.reports.retrieve(actor, 'calibration', query.cycleId),
    );
  }

  @Get('participation')
  participation(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Participation report retrieved',
      this.reports.retrieve(actor, 'participation', query.cycleId),
    );
  }

  @Get('distribution')
  distribution(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Distribution report retrieved',
      this.reports.retrieve(actor, 'distribution', query.cycleId),
    );
  }

  @Get('perspectives')
  perspectives(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Perspectives report retrieved',
      this.reports.retrieve(actor, 'perspectives', query.cycleId),
    );
  }

  @Get('objectives')
  objectives(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Objectives report retrieved',
      this.reports.retrieve(actor, 'objectives', query.cycleId),
    );
  }

  @Get('compare')
  compare(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('cycleId', { otherCycleId: objectId().required() })))
    query: any,
  ) {
    return ok(
      'Cycle comparison retrieved',
      this.reports.compare(actor, query.cycleId, query.otherCycleId),
    );
  }

  @Get('export')
  export(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('cycleId', { report: oneOf(REPORTS).required() })))
    query: any,
  ) {
    return ok(
      'Report exported',
      this.reports.export(actor, query.report, query.cycleId),
    );
  }

  @Get('schedules/all')
  schedules(@CurrentActor() actor: Actor) {
    return ok('Report schedules retrieved', this.reports.listSchedules(actor));
  }

  @Post('schedules/add')
  addSchedule(
    @CurrentActor() actor: Actor,
    @Body(valid(scheduleBody)) body: any,
  ) {
    return created('Report scheduled', this.reports.addSchedule(actor, body));
  }

  @Delete('schedules/remove')
  removeSchedule(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('scheduleId'))) query: any,
  ) {
    return ok(
      'Report schedule removed',
      this.reports.removeSchedule(actor, query.scheduleId),
    );
  }
}
