import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { activityQueryKeys } from '../shared/activity/activity.service';
import { created, ok } from '../shared/util/respond';
import {
  exportKeys,
  idQuery,
  query as querySchema,
  reasonBody,
  valid,
} from '../shared/util/validation';
import { DevelopmentPlanService } from './development-plan.service';
import { ImprovementPlanService } from './improvement-plan.service';
import {
  acknowledgeBody,
  addDevelopmentBody,
  addPlanBody,
  addRequestBody,
  addTemplateBody,
  afterFeedbackQuery,
  answerBody,
  answerQuery,
  assignTemplateBody,
  changeManagerBody,
  checkInBody,
  closeBody,
  conversationBody,
  employeeNoteBody,
  extendBody,
  listDevelopmentQuery,
  listPlansQuery,
  listRequestsQuery,
  listTemplatesQuery,
  offerBody,
  pauseBody,
  planQuery,
  privacyBody,
  recordMeetingBody,
  requestQuery,
  suggestBody,
  supportQuery,
  templateQuery,
  updateDevelopmentBody,
  updateNoteBody,
  updatePlanBody,
  updateTemplateBody,
} from './plan.validation';

const byPlan = valid(planQuery);
const byRequest = valid(requestQuery);
const byTemplate = valid(templateQuery);
const withReason = valid(reasonBody());

@Controller('performance-management/improvement-plans')
@PerformanceRoute()
export class ImprovementPlanController {
  constructor(private readonly plans: ImprovementPlanService) {}

  @Get('requests/all')
  requests(
    @CurrentActor() actor: Actor,
    @Query(valid(listRequestsQuery)) query: any,
  ) {
    return ok('Plan requests retrieved', this.plans.listRequests(actor, query));
  }

  @Post('requests/add')
  addRequest(
    @CurrentActor() actor: Actor,
    @Body(valid(addRequestBody)) body: any,
  ) {
    return created('Plan requested', this.plans.addRequest(actor, body));
  }

  @Patch('requests/withdraw')
  withdraw(@CurrentActor() actor: Actor, @Query(byRequest) query: any) {
    return ok(
      'Request withdrawn',
      this.plans.withdrawRequest(actor, query.requestId),
    );
  }

  @Patch('requests/approve')
  @AdminOnly()
  approve(@CurrentActor() actor: Actor, @Query(byRequest) query: any) {
    return ok(
      'Request approved and plan drafted',
      this.plans.approveRequest(actor, query.requestId),
    );
  }

  @Patch('requests/decline')
  @AdminOnly()
  decline(
    @CurrentActor() actor: Actor,
    @Query(byRequest) query: any,
    @Body(withReason) body: any,
  ) {
    return ok(
      'Request declined',
      this.plans.declineRequest(actor, query.requestId, body.reason),
    );
  }

  @Get('all')
  list(@CurrentActor() actor: Actor, @Query(valid(listPlansQuery)) query: any) {
    return ok('Improvement plans retrieved', this.plans.list(actor, query));
  }

  @Get('retrieve')
  retrieve(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok(
      'Improvement plan retrieved',
      this.plans.retrieve(actor, query.planId),
    );
  }

  @Get('activity')
  activity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('planId', activityQueryKeys))) query: any,
  ) {
    return ok('Plan activity retrieved', this.plans.listActivity(actor, query));
  }

  @Get('export')
  @AdminOnly()
  export(
    @CurrentActor() actor: Actor,
    @Query(valid(querySchema(exportKeys))) query: any,
  ) {
    return ok('Improvement plans exported', this.plans.export(actor, query));
  }

  @Post('add')
  @AdminOnly()
  add(@CurrentActor() actor: Actor, @Body(valid(addPlanBody)) body: any) {
    return created('Plan drafted', this.plans.add(actor, body));
  }

  @Patch('update')
  @AdminOnly()
  update(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(updatePlanBody)) body: any,
  ) {
    return ok('Plan updated', this.plans.update(actor, query.planId, body));
  }

  @Patch('open')
  @AdminOnly()
  open(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok('Plan opened', this.plans.open(actor, query.planId));
  }

  @Patch('acknowledge')
  acknowledge(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(acknowledgeBody)) body: any,
  ) {
    return ok(
      'Plan acknowledged',
      this.plans.acknowledge(actor, query.planId, body),
    );
  }

  @Patch('record-meeting')
  recordMeeting(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(recordMeetingBody)) body: any,
  ) {
    return ok(
      'Meeting recorded',
      this.plans.recordMeeting(actor, query.planId, body),
    );
  }

  @Post('check-ins/add')
  checkIn(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(checkInBody)) body: any,
  ) {
    return created(
      'Check-in recorded',
      this.plans.checkIn(actor, query.planId, body),
    );
  }

  @Post('employee-notes/add')
  employeeNote(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(employeeNoteBody)) body: any,
  ) {
    return created(
      'Note added',
      this.plans.addEmployeeNote(actor, query.planId, body.text),
    );
  }

  @Patch('support/confirm')
  confirmSupport(
    @CurrentActor() actor: Actor,
    @Query(valid(supportQuery)) query: any,
  ) {
    return ok(
      'Support confirmed',
      this.plans.confirmSupport(actor, query.planId, query.supportId),
    );
  }

  @Patch('pause')
  @AdminOnly()
  pause(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(pauseBody)) body: any,
  ) {
    return ok('Plan paused', this.plans.pause(actor, query.planId, body.note));
  }

  @Patch('resume')
  @AdminOnly()
  resume(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok('Plan resumed', this.plans.resume(actor, query.planId));
  }

  @Patch('extend')
  @AdminOnly()
  extend(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(extendBody)) body: any,
  ) {
    return ok('Plan extended', this.plans.extend(actor, query.planId, body));
  }

  @Patch('change-manager')
  @AdminOnly()
  changeManager(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(changeManagerBody)) body: any,
  ) {
    return ok(
      'Plan manager changed',
      this.plans.changeManager(actor, query.planId, body),
    );
  }

  @Patch('close')
  @AdminOnly()
  close(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(closeBody)) body: any,
  ) {
    return ok('Plan closed', this.plans.close(actor, query.planId, body));
  }

  @Patch('cancel')
  @AdminOnly()
  cancel(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(withReason) body: any,
  ) {
    return ok(
      'Plan cancelled',
      this.plans.cancel(actor, query.planId, body.reason),
    );
  }

  @Patch('nudge')
  @AdminOnly()
  nudge(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok('Reminder sent', this.plans.nudge(actor, query.planId));
  }
}

@Controller('performance-management/development-plans')
@PerformanceRoute()
export class DevelopmentPlanController {
  constructor(private readonly plans: DevelopmentPlanService) {}

  @Get('all')
  list(
    @CurrentActor() actor: Actor,
    @Query(valid(listDevelopmentQuery)) query: any,
  ) {
    return ok('Development plans retrieved', this.plans.list(actor, query));
  }

  @Get('retrieve')
  retrieve(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok(
      'Development plan retrieved',
      this.plans.retrieve(actor, query.planId),
    );
  }

  @Get('training-needs')
  @AdminOnly()
  needs(@CurrentActor() actor: Actor) {
    return ok('Training needs retrieved', this.plans.needs(actor));
  }

  @Get('no-plan-after-360')
  @AdminOnly()
  withoutPlan(
    @CurrentActor() actor: Actor,
    @Query(valid(afterFeedbackQuery)) query: any,
  ) {
    return ok(
      'People without a plan retrieved',
      this.plans.withoutPlan(actor, query.feedbackCycleId),
    );
  }

  @Get('export')
  @AdminOnly()
  export(@CurrentActor() actor: Actor) {
    return ok('Development plans exported', this.plans.export(actor));
  }

  @Post('add')
  add(
    @CurrentActor() actor: Actor,
    @Body(valid(addDevelopmentBody)) body: any,
  ) {
    return created('Development plan started', this.plans.add(actor, body));
  }

  @Patch('update')
  update(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(updateDevelopmentBody)) body: any,
  ) {
    return ok(
      'Development plan updated',
      this.plans.update(actor, query.planId, body),
    );
  }

  @Patch('agree')
  agree(@CurrentActor() actor: Actor, @Query(byPlan) query: any) {
    return ok('Development plan agreed', this.plans.agree(actor, query.planId));
  }

  @Patch('privacy')
  privacy(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(privacyBody)) body: any,
  ) {
    return ok(
      'Plan privacy changed',
      this.plans.setPrivacy(actor, query.planId, body.private),
    );
  }

  @Post('updates/add')
  addUpdate(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(updateNoteBody)) body: any,
  ) {
    return created(
      'Update added',
      this.plans.addUpdate(actor, query.planId, body),
    );
  }

  @Post('conversations/add')
  addConversation(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(conversationBody)) body: any,
  ) {
    return created(
      'Conversation logged',
      this.plans.addConversation(actor, query.planId, body),
    );
  }

  @Post('suggestions/add')
  suggest(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(suggestBody)) body: any,
  ) {
    return created(
      'Goal suggested',
      this.plans.suggest(actor, query.planId, body),
    );
  }

  @Patch('suggestions/answer')
  answerSuggestion(
    @CurrentActor() actor: Actor,
    @Query(valid(answerQuery)) query: any,
    @Body(valid(answerBody)) body: any,
  ) {
    return ok(
      'Suggestion answered',
      this.plans.answerSuggestion(
        actor,
        query.planId,
        query.itemId,
        body.accept,
      ),
    );
  }

  @Post('support/offer')
  offer(
    @CurrentActor() actor: Actor,
    @Query(byPlan) query: any,
    @Body(valid(offerBody)) body: any,
  ) {
    return created(
      'Support offered',
      this.plans.offerSupport(actor, query.planId, body.text),
    );
  }

  @Patch('support/answer')
  answerOffer(
    @CurrentActor() actor: Actor,
    @Query(valid(answerQuery)) query: any,
    @Body(valid(answerBody)) body: any,
  ) {
    return ok(
      'Offer answered',
      this.plans.answerOffer(actor, query.planId, query.itemId, body.accept),
    );
  }

  @Get('templates/all')
  templates(
    @CurrentActor() actor: Actor,
    @Query(valid(listTemplatesQuery)) query: any,
  ) {
    return ok('Templates retrieved', this.plans.listTemplates(actor, query));
  }

  @Get('templates/retrieve')
  template(@CurrentActor() actor: Actor, @Query(byTemplate) query: any) {
    return ok(
      'Template retrieved',
      this.plans.requireTemplate(actor, query.templateId),
    );
  }

  @Post('templates/add')
  @AdminOnly()
  addTemplate(
    @CurrentActor() actor: Actor,
    @Body(valid(addTemplateBody)) body: any,
  ) {
    return created('Template created', this.plans.addTemplate(actor, body));
  }

  @Patch('templates/update')
  @AdminOnly()
  updateTemplate(
    @CurrentActor() actor: Actor,
    @Query(byTemplate) query: any,
    @Body(valid(updateTemplateBody)) body: any,
  ) {
    return ok(
      'Template updated',
      this.plans.updateTemplate(actor, query.templateId, body),
    );
  }

  @Patch('templates/publish')
  @AdminOnly()
  publishTemplate(@CurrentActor() actor: Actor, @Query(byTemplate) query: any) {
    return ok(
      'Template published',
      this.plans.moveTemplate(actor, query.templateId, 'published'),
    );
  }

  @Patch('templates/archive')
  @AdminOnly()
  archiveTemplate(@CurrentActor() actor: Actor, @Query(byTemplate) query: any) {
    return ok(
      'Template archived',
      this.plans.moveTemplate(actor, query.templateId, 'archived'),
    );
  }

  @Post('templates/assign')
  assignTemplate(
    @CurrentActor() actor: Actor,
    @Query(byTemplate) query: any,
    @Body(valid(assignTemplateBody)) body: any,
  ) {
    return created(
      'Template assigned',
      this.plans.assignTemplate(actor, query.templateId, body.employeeIds),
    );
  }
}
