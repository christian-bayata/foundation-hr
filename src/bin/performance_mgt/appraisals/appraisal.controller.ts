import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { SessionService } from '../calibration/session.service';
import { cycleQuery } from '../cycles/cycle.validation';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { activityQueryKeys } from '../shared/activity/activity.service';
import { created, ok } from '../shared/util/respond';
import { idQuery, reasonBody, valid } from '../shared/util/validation';
import { AppraisalService } from './appraisal.service';
import { ReleaseService } from './release.service';
import {
  acknowledgeBody,
  addAppealBody,
  appealQuery,
  appraisalQuery,
  assignAppealBody,
  commentBody,
  decideAppealBody,
  evidenceBody,
  evidenceQuery,
  exemptBody,
  exportAppraisalsQuery,
  extendBody,
  listAppealsQuery,
  listAppraisalsQuery,
  logConversationBody,
  managerReviewBody,
  planConversationBody,
  reassignBody,
  releaseBody,
  returnBody,
  secondAgreeBody,
  selfReviewBody,
  signBody,
  signOffQuery,
  stageCountsQuery,
  statementBody,
} from './appraisal.validation';

const byId = valid(appraisalQuery);
const byAppeal = valid(appealQuery);
const withReason = valid(reasonBody());

@Controller('performance-management/appraisals')
@PerformanceRoute()
export class AppraisalController {
  constructor(
    private readonly appraisals: AppraisalService,
    private readonly results: ReleaseService,
    private readonly sessions: SessionService,
  ) {}

  @Get('all')
  list(
    @CurrentActor() actor: Actor,
    @Query(valid(listAppraisalsQuery)) query: any,
  ) {
    return ok('Appraisals retrieved', this.appraisals.list(actor, query));
  }

  @Get('stage-counts')
  stageCounts(
    @CurrentActor() actor: Actor,
    @Query(valid(stageCountsQuery)) query: any,
  ) {
    return ok(
      'Appraisal stage counts retrieved',
      this.appraisals.stageCounts(actor, query),
    );
  }

  @Get('retrieve')
  retrieve(@CurrentActor() actor: Actor, @Query(byId) query: any) {
    return ok(
      'Appraisal retrieved',
      this.appraisals.retrieve(actor, query.appraisalId),
    );
  }

  @Get('activity')
  activity(
    @CurrentActor() actor: Actor,
    @Query(valid(idQuery('appraisalId', activityQueryKeys))) query: any,
  ) {
    return ok(
      'Appraisal activity retrieved',
      this.appraisals.listActivity(actor, query),
    );
  }

  @Get('export')
  @AdminOnly()
  export(
    @CurrentActor() actor: Actor,
    @Query(valid(exportAppraisalsQuery)) query: any,
  ) {
    return ok('Appraisals exported', this.appraisals.export(actor, query));
  }

  @Post('evidence/add')
  addEvidence(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(evidenceBody)) body: any,
  ) {
    return created(
      'Evidence added',
      this.appraisals.addEvidence(actor, query.appraisalId, body),
    );
  }

  @Delete('evidence/remove')
  removeEvidence(
    @CurrentActor() actor: Actor,
    @Query(valid(evidenceQuery)) query: any,
  ) {
    return ok(
      'Evidence removed',
      this.appraisals.removeEvidence(
        actor,
        query.appraisalId,
        query.evidenceId,
      ),
    );
  }

  @Post('comments/add')
  addComment(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(commentBody)) body: any,
  ) {
    return created(
      'Comment added',
      this.appraisals.addComment(actor, query.appraisalId, body),
    );
  }

  @Patch('self-assessment/save-draft')
  saveSelf(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(selfReviewBody)) body: any,
  ) {
    return ok(
      'Self-assessment saved',
      this.appraisals.saveSelf(actor, query.appraisalId, body),
    );
  }

  @Patch('self-assessment/submit')
  submitSelf(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(selfReviewBody)) body: any,
  ) {
    return ok(
      'Self-assessment submitted',
      this.appraisals.submitSelf(actor, query.appraisalId, body),
    );
  }

  @Patch('manager-review/save-draft')
  saveManager(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(managerReviewBody)) body: any,
  ) {
    return ok(
      'Manager review saved',
      this.appraisals.saveManager(actor, query.appraisalId, body),
    );
  }

  @Patch('manager-review/submit')
  submitManager(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(managerReviewBody)) body: any,
  ) {
    return ok(
      'Manager review submitted',
      this.appraisals.submitManager(actor, query.appraisalId, body),
    );
  }

  @Patch('second-review/agree')
  agree(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(secondAgreeBody)) body: any,
  ) {
    return ok(
      'Review agreed',
      this.appraisals.agree(actor, query.appraisalId, body),
    );
  }

  @Patch('second-review/send-back')
  sendBack(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(withReason) body: any,
  ) {
    return ok(
      'Review sent back',
      this.appraisals.sendBack(actor, query.appraisalId, body.reason),
    );
  }

  @Patch('second-review/reassign')
  @AdminOnly()
  reassign(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(reassignBody)) body: any,
  ) {
    return ok(
      'Second reviewer changed',
      this.appraisals.reassignSecond(actor, query.appraisalId, body),
    );
  }

  @Post('unlock-request')
  requestUnlock(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(withReason) body: any,
  ) {
    return created(
      'Unlock requested',
      this.appraisals.requestUnlock(actor, query.appraisalId, body.reason),
    );
  }

  @Patch('unlock')
  @AdminOnly()
  unlock(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(withReason) body: any,
  ) {
    return ok(
      'Review unlocked',
      this.appraisals.unlock(actor, query.appraisalId, body.reason),
    );
  }

  @Patch('extend')
  @AdminOnly()
  extend(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(extendBody)) body: any,
  ) {
    return ok(
      'Due date extended',
      this.appraisals.extend(actor, query.appraisalId, body),
    );
  }

  @Patch('exempt')
  @AdminOnly()
  exempt(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(exemptBody)) body: any,
  ) {
    return ok(
      'Person exempted',
      this.appraisals.exempt(actor, query.appraisalId, body),
    );
  }

  @Patch('exempt/undo')
  @AdminOnly()
  undoExempt(@CurrentActor() actor: Actor, @Query(byId) query: any) {
    return ok(
      'Exemption undone',
      this.appraisals.undoExempt(actor, query.appraisalId),
    );
  }

  @Get('sign-off/retrieve')
  signOff(
    @CurrentActor() actor: Actor,
    @Query(valid(signOffQuery)) query: any,
  ) {
    return ok(
      'Final sign-off retrieved',
      this.sessions.listSignOff(actor, query.cycleId),
    );
  }

  @Patch('sign-off/sign')
  sign(@CurrentActor() actor: Actor, @Body(valid(signBody)) body: any) {
    return ok('Ratings signed', this.sessions.sign(actor, body.sessionId));
  }

  @Patch('sign-off/return')
  returnToPanel(
    @CurrentActor() actor: Actor,
    @Body(valid(returnBody)) body: any,
  ) {
    return ok(
      'Ratings returned to the panel',
      this.sessions.returnToPanel(actor, body.sessionId, body.reason),
    );
  }

  @Post('release/schedule')
  @AdminOnly()
  scheduleRelease(
    @CurrentActor() actor: Actor,
    @Query(valid(cycleQuery)) query: any,
    @Body(valid(releaseBody)) body: any,
  ) {
    return created(
      'Release scheduled',
      this.results.schedule(actor, query.cycleId, body),
    );
  }

  @Patch('release/cancel')
  @AdminOnly()
  cancelRelease(
    @CurrentActor() actor: Actor,
    @Query(valid(cycleQuery)) query: any,
    @Body(withReason) body: any,
  ) {
    return ok(
      'Release cancelled',
      this.results.cancel(actor, query.cycleId, body.reason),
    );
  }

  @Patch('acknowledge')
  acknowledge(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(acknowledgeBody)) body: any,
  ) {
    return ok(
      'Result acknowledged',
      this.appraisals.acknowledge(actor, query.appraisalId, body.comment),
    );
  }

  @Patch('conversations/plan')
  planConversation(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(planConversationBody)) body: any,
  ) {
    return ok(
      'Conversation planned',
      this.appraisals.planConversation(
        actor,
        query.appraisalId,
        body.plannedFor,
      ),
    );
  }

  @Patch('conversations/log')
  logConversation(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(logConversationBody)) body: any,
  ) {
    return ok(
      'Conversation logged',
      this.appraisals.logConversation(actor, query.appraisalId, body),
    );
  }

  @Get('appeals/all')
  appeals(
    @CurrentActor() actor: Actor,
    @Query(valid(listAppealsQuery)) query: any,
  ) {
    return ok('Appeals retrieved', this.results.listAppeals(actor, query));
  }

  @Post('appeals/add')
  addAppeal(
    @CurrentActor() actor: Actor,
    @Query(byId) query: any,
    @Body(valid(addAppealBody)) body: any,
  ) {
    return created(
      'Appeal opened',
      this.results.addAppeal(actor, query.appraisalId, body),
    );
  }

  @Patch('appeals/assign')
  @AdminOnly()
  assignAppeal(
    @CurrentActor() actor: Actor,
    @Query(byAppeal) query: any,
    @Body(valid(assignAppealBody)) body: any,
  ) {
    return ok(
      'Appeal assigned',
      this.results.assignAppeal(actor, query.appealId, body.reviewerId),
    );
  }

  @Patch('appeals/statement')
  statement(
    @CurrentActor() actor: Actor,
    @Query(byAppeal) query: any,
    @Body(valid(statementBody)) body: any,
  ) {
    return ok(
      'Statement added',
      this.results.addStatement(actor, query.appealId, body.text),
    );
  }

  @Patch('appeals/decide')
  decide(
    @CurrentActor() actor: Actor,
    @Query(byAppeal) query: any,
    @Body(valid(decideAppealBody)) body: any,
  ) {
    return ok(
      'Appeal decided',
      this.results.decide(actor, query.appealId, body),
    );
  }
}
