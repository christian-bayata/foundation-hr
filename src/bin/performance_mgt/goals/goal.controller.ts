import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { activityQueryKeys } from '../shared/activity/activity.service';
import { badRequest } from '../shared/util/fail';
import { created, ok } from '../shared/util/respond';
import { idQuery, valid } from '../shared/util/validation';
import { GoalService } from './goal.service';
import {
  addGoalBody,
  bulkBody,
  checkInBody,
  goalQuery,
  groupQuery,
  listGoalsQuery,
  removeGoalBody,
  sendBackBody,
  sheetBody,
  templateQuery,
  updateGoalBody,
} from './goal.validation';

@Controller('performance-management/goals')
@PerformanceRoute()
export class GoalController {
  constructor(private readonly goals: GoalService) {}

  @Get('all')
  list(@CurrentActor() actor: Actor, @Query(valid(listGoalsQuery)) query: any) {
    return ok('Goals retrieved', this.goals.list(actor, query));
  }

  @Get('retrieve')
  retrieve(@CurrentActor() actor: Actor, @Query(valid(goalQuery)) query: any) {
    return ok('Goal retrieved', this.goals.retrieve(actor, query.goalId));
  }

  @Get('departments/all')
  departments(
    @CurrentActor() actor: Actor,
    @Query(valid(groupQuery)) query: any,
  ) {
    return ok(
      'Department goals retrieved',
      this.goals.listDepartments(actor, query),
    );
  }

  @Get('employees/all')
  employees(
    @CurrentActor() actor: Actor,
    @Query(valid(groupQuery)) query: any,
  ) {
    return ok(
      'Employee goals retrieved',
      this.goals.listEmployees(actor, query),
    );
  }

  @Post('add')
  add(@CurrentActor() actor: Actor, @Body(valid(addGoalBody)) body: any) {
    return created('Goal added', this.goals.add(actor, body));
  }

  @Patch('update')
  update(
    @CurrentActor() actor: Actor,
    @Query(valid(goalQuery)) query: any,
    @Body(valid(updateGoalBody)) body: any,
  ) {
    return ok('Goal updated', this.goals.update(actor, query.goalId, body));
  }

  @Delete('remove')
  remove(
    @CurrentActor() actor: Actor,
    @Query(valid(goalQuery)) query: any,
    @Body(valid(removeGoalBody)) body: any,
  ) {
    return ok(
      'Goal deleted',
      this.goals.remove(actor, query.goalId, body.confirmTitle),
    );
  }

  @Post('check-ins/add')
  checkIn(
    @CurrentActor() actor: Actor,
    @Query(valid(goalQuery)) query: any,
    @Body(valid(checkInBody)) body: any,
  ) {
    return created(
      'Progress updated',
      this.goals.checkIn(actor, query.goalId, body),
    );
  }

  @Patch('submit')
  submit(@CurrentActor() actor: Actor, @Body(valid(sheetBody)) body: any) {
    return ok('Goals submitted', this.goals.submit(actor, body));
  }

  @Patch('approve')
  approve(@CurrentActor() actor: Actor, @Body(valid(sheetBody)) body: any) {
    return ok('Goals approved', this.goals.approve(actor, body));
  }

  @Patch('send-back')
  sendBack(@CurrentActor() actor: Actor, @Body(valid(sendBackBody)) body: any) {
    return ok('Goals sent back', this.goals.sendBack(actor, body));
  }

  @Patch('publish')
  @AdminOnly()
  publish(@CurrentActor() actor: Actor, @Body(valid(sheetBody)) body: any) {
    return ok('Goals published', this.goals.publish(actor, body));
  }

  @Get('bulk-upload/template')
  template(@Query(valid(templateQuery)) query: any) {
    return ok(
      'Goal upload template retrieved',
      this.goals.template(query.framework),
    );
  }

  @Post('bulk-upload')
  @HttpCode(200)
  @AdminOnly()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024, files: 1 },
    }),
  )
  bulkUpload(
    @CurrentActor() actor: Actor,
    @Body(valid(bulkBody)) body: any,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const csv: string | undefined = file
      ? file.buffer.toString('utf8')
      : body.csv;
    if (!csv) return badRequest('Attach a CSV file or send its text as "csv"');
    return ok(
      'Goal upload checked',
      this.goals.bulkUpload(actor, { ...body, csv }),
    );
  }

  @Get('activity')
  activity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('goalId', activityQueryKeys))) query: any,
  ) {
    return ok('Goal activity retrieved', this.goals.listActivity(actor, query));
  }
}
