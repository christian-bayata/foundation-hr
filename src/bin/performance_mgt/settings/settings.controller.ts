import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AdminOnly, CurrentActor, type Actor } from '../shared/access/actor';
import { PerformanceRoute } from '../shared/access/performance.guard';
import { badRequest } from '../shared/util/fail';
import { created, ok } from '../shared/util/respond';
import { idQuery, objectId, valid } from '../shared/util/validation';
import type { SettingsSection } from './settings.defaults';
import { QuestionSetService } from './question-set.service';
import { PerformanceSettingsService } from './settings.service';
import { PerspectiveWeightService } from './weight.service';
import {
  addCompetencyBody,
  addQuestionBody,
  addQuestionSetBody,
  questionSetQuery,
  retrieveSettingsQuery,
  saveWeightsBody,
  SECTION_SCHEMAS,
  sectionQuery,
  updateQuestionBody,
  updateQuestionSetBody,
  weightTargetQuery,
} from './settings.validation';

const setQuery = valid(idQuery('questionSetId'));
const questionQuery = valid(
  idQuery('questionSetId', { questionId: objectId().required() }),
);

@Controller('performance-management/settings')
@PerformanceRoute()
@AdminOnly()
export class PerformanceSettingsController {
  constructor(
    private readonly settings: PerformanceSettingsService,
    private readonly sets: QuestionSetService,
  ) {}

  @Get('retrieve')
  retrieve(
    @CurrentActor() actor: Actor,
    @Query(valid(retrieveSettingsQuery)) query: { section?: SettingsSection },
  ) {
    return ok(
      'Performance settings retrieved',
      this.settings.retrieve(actor, query.section),
    );
  }

  @Patch('update')
  update(
    @CurrentActor() actor: Actor,
    @Query(valid(sectionQuery)) query: { section: SettingsSection },
    @Body() body: Record<string, any>,
  ) {
    const { error, value } = SECTION_SCHEMAS[query.section]
      .required()
      .validate(body, { abortEarly: false });
    if (error)
      return badRequest(
        error.details.map((detail) => detail.message).join('. '),
      );
    return ok(
      'Performance settings updated',
      this.settings.update(actor, query.section, value),
    );
  }

  @Post('reset')
  @HttpCode(200)
  reset(
    @CurrentActor() actor: Actor,
    @Query(valid(sectionQuery)) query: { section: SettingsSection },
  ) {
    return ok(
      'Performance settings reset',
      this.settings.reset(actor, query.section),
    );
  }

  @Get('question-sets/all')
  listSets(
    @CurrentActor() actor: Actor,
    @Query(valid(questionSetQuery)) query: any,
  ) {
    return ok('Question sets retrieved', this.sets.list(actor, query));
  }

  @Get('question-sets/retrieve')
  retrieveSet(@CurrentActor() actor: Actor, @Query(setQuery) query: any) {
    return ok(
      'Question set retrieved',
      this.sets.require(actor.organizationId, query.questionSetId),
    );
  }

  @Post('question-sets/add')
  addSet(
    @CurrentActor() actor: Actor,
    @Body(valid(addQuestionSetBody)) body: any,
  ) {
    return created('Question set created', this.sets.add(actor, body));
  }

  @Patch('question-sets/update')
  updateSet(
    @CurrentActor() actor: Actor,
    @Query(setQuery) query: any,
    @Body(valid(updateQuestionSetBody)) body: any,
  ) {
    return ok(
      'Question set updated',
      this.sets.update(actor, query.questionSetId, body),
    );
  }

  @Delete('question-sets/remove')
  removeSet(@CurrentActor() actor: Actor, @Query(setQuery) query: any) {
    return ok(
      'Question set deleted',
      this.sets.remove(actor, query.questionSetId),
    );
  }

  @Post('question-sets/duplicate')
  duplicateSet(@CurrentActor() actor: Actor, @Query(setQuery) query: any) {
    return created(
      'Question set duplicated',
      this.sets.duplicate(actor, query.questionSetId),
    );
  }

  @Patch('question-sets/publish')
  publishSet(@CurrentActor() actor: Actor, @Query(setQuery) query: any) {
    return ok(
      'Question set published',
      this.sets.publish(actor, query.questionSetId),
    );
  }

  @Patch('question-sets/archive')
  archiveSet(@CurrentActor() actor: Actor, @Query(setQuery) query: any) {
    return ok(
      'Question set archived',
      this.sets.archive(actor, query.questionSetId),
    );
  }

  @Post('question-sets/questions/add')
  addQuestion(
    @CurrentActor() actor: Actor,
    @Query(setQuery) query: any,
    @Body(valid(addQuestionBody)) body: any,
  ) {
    return created(
      'Question added',
      this.sets.addQuestion(actor, query.questionSetId, body),
    );
  }

  @Patch('question-sets/questions/update')
  updateQuestion(
    @CurrentActor() actor: Actor,
    @Query(questionQuery) query: any,
    @Body(valid(updateQuestionBody)) body: any,
  ) {
    return ok(
      'Question updated',
      this.sets.updateQuestion(
        actor,
        query.questionSetId,
        query.questionId,
        body,
      ),
    );
  }

  @Delete('question-sets/questions/remove')
  removeQuestion(
    @CurrentActor() actor: Actor,
    @Query(questionQuery) query: any,
  ) {
    return ok(
      'Question removed',
      this.sets.removeQuestion(actor, query.questionSetId, query.questionId),
    );
  }

  @Get('competencies/all')
  listCompetencies(@CurrentActor() actor: Actor) {
    return ok('Competencies retrieved', this.sets.listCompetencies(actor));
  }

  @Post('competencies/add')
  addCompetency(
    @CurrentActor() actor: Actor,
    @Body(valid(addCompetencyBody)) body: any,
  ) {
    return created('Competency added', this.sets.addCompetency(actor, body));
  }
}

/** Open to heads of department, who may set the weights of their own. */
@Controller('performance-management/settings/perspective-weights')
@PerformanceRoute()
export class PerspectiveWeightController {
  constructor(private readonly weights: PerspectiveWeightService) {}

  @Get('all')
  list(@CurrentActor() actor: Actor) {
    return ok('Scorecard weights retrieved', this.weights.list(actor));
  }

  @Patch('update')
  update(
    @CurrentActor() actor: Actor,
    @Body(valid(saveWeightsBody)) body: any,
  ) {
    return ok('Scorecard weights updated', this.weights.save(actor, body));
  }

  @Delete('remove')
  remove(
    @CurrentActor() actor: Actor,
    @Query(valid(weightTargetQuery)) query: any,
  ) {
    return ok(
      'Scorecard weights set back to the standard',
      this.weights.remove(actor, query),
    );
  }
}
