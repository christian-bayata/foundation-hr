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
  oneOf,
  paging,
  query as querySchema,
  valid,
} from '../shared/util/validation';
import { FeedbackService } from './feedback.service';
import {
  addFeedbackCycleBody,
  addSubjectBody,
  approveRatersBody,
  conversationBody,
  declineRequestBody,
  excludeSubjectBody,
  extendSubjectBody,
  feedbackCycleQuery,
  holdReportBody,
  listFeedbackQuery,
  listRatersQuery,
  listSubjectsQuery,
  nominateBody,
  raterQuery,
  rejectRaterBody,
  remindRatersBody,
  removeRaterBody,
  responseBody,
  subjectQuery,
  updateFeedbackCycleBody,
} from './feedback.validation';

const byCycle = valid(feedbackCycleQuery);
const bySubject = valid(subjectQuery);
const byRater = valid(raterQuery);

@Controller('performance-management/360-feedback')
@PerformanceRoute()
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('cycles/all')
  list(
    @CurrentActor() actor: Actor,
    @Query(valid(listFeedbackQuery)) query: any,
  ) {
    return ok('360 cycles retrieved', this.feedback.list(actor, query));
  }

  @Get('cycles/retrieve')
  @AdminOnly()
  retrieve(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      '360 cycle retrieved',
      this.feedback.retrieve(actor, query.feedbackCycleId),
    );
  }

  @Post('cycles/add')
  @AdminOnly()
  add(
    @CurrentActor() actor: Actor,
    @Body(valid(addFeedbackCycleBody)) body: any,
  ) {
    return created(
      '360 cycle created as a draft',
      this.feedback.add(actor, body),
    );
  }

  @Patch('cycles/update')
  @AdminOnly()
  update(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(updateFeedbackCycleBody)) body: any,
  ) {
    return ok(
      '360 cycle updated',
      this.feedback.update(actor, query.feedbackCycleId, body),
    );
  }

  @Patch('cycles/publish')
  @AdminOnly()
  publish(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      '360 cycle opened',
      this.feedback.publish(actor, query.feedbackCycleId),
    );
  }

  @Patch('cycles/close')
  @AdminOnly()
  close(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      '360 cycle closed',
      this.feedback.close(actor, query.feedbackCycleId),
    );
  }

  @Get('cycles/export')
  @AdminOnly()
  export(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      '360 results exported',
      this.feedback.export(actor, query.feedbackCycleId),
    );
  }

  @Get('cycles/activity')
  @AdminOnly()
  activity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('feedbackCycleId', activityQueryKeys))) query: any,
  ) {
    return ok(
      '360 activity retrieved',
      this.feedback.listActivity(actor, query),
    );
  }

  @Get('subjects/all')
  subjects(
    @CurrentActor() actor: Actor,
    @Query(valid(listSubjectsQuery)) query: any,
  ) {
    return ok(
      '360 subjects retrieved',
      this.feedback.listSubjects(actor, query),
    );
  }

  @Post('subjects/add')
  @AdminOnly()
  addSubjects(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(addSubjectBody)) body: any,
  ) {
    return created(
      'People added',
      this.feedback.addSubjects(actor, query.feedbackCycleId, body),
    );
  }

  @Patch('subjects/exclude')
  @AdminOnly()
  excludeSubject(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(excludeSubjectBody)) body: any,
  ) {
    return ok(
      'Person excluded',
      this.feedback.excludeSubject(actor, query.subjectId, body),
    );
  }

  @Patch('subjects/extend')
  @AdminOnly()
  extendSubject(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(extendSubjectBody)) body: any,
  ) {
    return ok(
      'Closing date extended',
      this.feedback.extendSubject(actor, query.subjectId, body),
    );
  }

  @Get('raters/all')
  raters(
    @CurrentActor() actor: Actor,
    @Query(valid(listRatersQuery)) query: any,
  ) {
    return ok('Raters retrieved', this.feedback.listRaters(actor, query));
  }

  @Post('raters/nominate')
  nominate(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(nominateBody)) body: any,
  ) {
    return created(
      'Raters chosen',
      this.feedback.nominate(actor, query.subjectId, body.raters),
    );
  }

  @Patch('raters/approve')
  approve(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(approveRatersBody)) body: any,
  ) {
    return ok(
      'Raters approved',
      this.feedback.approveRaters(actor, query.subjectId, body),
    );
  }

  @Patch('raters/reject')
  reject(
    @CurrentActor() actor: Actor,
    @Query(byRater) query: any,
    @Body(valid(rejectRaterBody)) body: any,
  ) {
    return ok(
      'Rater rejected',
      this.feedback.rejectRater(actor, query.raterId, body.reason),
    );
  }

  @Patch('raters/remove')
  remove(
    @CurrentActor() actor: Actor,
    @Query(byRater) query: any,
    @Body(valid(removeRaterBody)) body: any,
  ) {
    return ok(
      'Rater removed',
      this.feedback.removeRater(actor, query.raterId, body.reason),
    );
  }

  @Get('raters/to-chase')
  @AdminOnly()
  toChase(
    @CurrentActor() actor: Actor,
    @Query(
      valid(
        idQuery('feedbackCycleId', {
          ...paging,
          status: oneOf(['waiting', 'started']),
        }),
      ),
    )
    query: any,
  ) {
    return ok('Raters to chase retrieved', this.feedback.toChase(actor, query));
  }

  @Post('raters/remind')
  @HttpCode(200)
  @AdminOnly()
  remind(
    @CurrentActor() actor: Actor,
    @Query(byCycle) query: any,
    @Body(valid(remindRatersBody)) body: any,
  ) {
    return ok(
      'Reminder sent',
      this.feedback.remind(actor, query.feedbackCycleId, body),
    );
  }

  @Get('my-requests/all')
  myRequests(
    @CurrentActor() actor: Actor,
    @Query(valid(querySchema(paging))) query: any,
  ) {
    return ok(
      'Feedback requests retrieved',
      this.feedback.myRequests(actor, query),
    );
  }

  @Patch('my-requests/save-draft')
  saveResponse(
    @CurrentActor() actor: Actor,
    @Query(byRater) query: any,
    @Body(valid(responseBody)) body: any,
  ) {
    return ok(
      'Feedback saved',
      this.feedback.saveResponse(actor, query.raterId, body.answers),
    );
  }

  @Patch('my-requests/submit')
  submitResponse(
    @CurrentActor() actor: Actor,
    @Query(byRater) query: any,
    @Body(valid(responseBody)) body: any,
  ) {
    return ok(
      'Feedback submitted',
      this.feedback.submitResponse(actor, query.raterId, body.answers),
    );
  }

  @Patch('my-requests/decline')
  decline(
    @CurrentActor() actor: Actor,
    @Query(byRater) query: any,
    @Body(valid(declineRequestBody)) body: any,
  ) {
    return ok(
      'Feedback declined',
      this.feedback.declineRequest(actor, query.raterId, body.reason),
    );
  }

  @Get('reports/retrieve')
  report(@CurrentActor() actor: Actor, @Query(bySubject) query: any) {
    return ok(
      '360 report retrieved',
      this.feedback.report(actor, query.subjectId),
    );
  }

  @Get('reports/johari')
  johari(@CurrentActor() actor: Actor, @Query(bySubject) query: any) {
    return ok(
      'Johari window retrieved',
      this.feedback.johari(actor, query.subjectId),
    );
  }

  @Patch('reports/approve')
  @AdminOnly()
  approveReport(@CurrentActor() actor: Actor, @Query(bySubject) query: any) {
    return ok(
      'Report approved',
      this.feedback.approveReport(actor, query.subjectId),
    );
  }

  @Patch('reports/approve-all')
  @AdminOnly()
  approveAll(@CurrentActor() actor: Actor, @Query(byCycle) query: any) {
    return ok(
      'Reports approved',
      this.feedback.approveAll(actor, query.feedbackCycleId),
    );
  }

  @Patch('reports/pull-back')
  @AdminOnly()
  pullBack(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(holdReportBody)) body: any,
  ) {
    return ok(
      'Report held back',
      this.feedback.pullBack(actor, query.subjectId, body.reason),
    );
  }

  @Patch('conversations/log')
  logConversation(
    @CurrentActor() actor: Actor,
    @Query(bySubject) query: any,
    @Body(valid(conversationBody)) body: any,
  ) {
    return ok(
      'Conversation logged',
      this.feedback.logConversation(actor, query.subjectId, body),
    );
  }
}
