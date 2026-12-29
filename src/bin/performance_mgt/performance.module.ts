import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModule } from '../../email/email.module';
import { NotificationModule } from '../generic/notification/notification.module';
import { User, UserSchema } from '../generic/auth/entity/user.schema';
import {
  Role,
  RoleSchema,
} from '../generic/setting/access-control/entity/role.schema';
import {
  UserRole,
  UserRoleSchema,
} from '../generic/setting/access-control/entity/user-role.schema';
import {
  Employee,
  EmployeeSchema,
} from '../core_hr/employee/entity/employee.schema';
import {
  ExitTracking,
  ExitTrackingSchema,
} from '../core_hr/offboarding/entity/exit-tracking.schema';
import {
  JobTitle,
  JobTitleSchema,
} from '../core_hr/organization/entity/job-title.schema';
import {
  OrganizationDepartment,
  OrganizationDepartmentSchema,
} from '../core_hr/organization/entity/organization-department.schema';
import {
  Organization,
  OrganizationSchema,
} from '../core_hr/organization/entity/organization.schema';
import {
  EmployeeRequest,
  EmployeeRequestSchema,
} from '../core_hr/request/entity/request.schema';
import { Appeal, AppealSchema } from './appraisals/appeal.schema';
import { AppraisalController } from './appraisals/appraisal.controller';
import {
  AppealRepository,
  AppraisalRepository,
} from './appraisals/appraisal.repository';
import { Appraisal, AppraisalSchema } from './appraisals/appraisal.schema';
import { AppraisalService } from './appraisals/appraisal.service';
import { ReleaseService } from './appraisals/release.service';
import { CalibrationController } from './calibration/session.controller';
import {
  BandMoveRepository,
  DiscussionRepository,
  SessionRepository,
} from './calibration/session.repository';
import {
  BandMove,
  BandMoveSchema,
  CalibrationSession,
  CalibrationSessionSchema,
  Discussion,
  DiscussionSchema,
} from './calibration/session.schema';
import { SessionService } from './calibration/session.service';
import {
  CycleController,
  PerformanceOverviewController,
} from './cycles/cycle.controller';
import { CycleRepository } from './cycles/cycle.repository';
import { Cycle, CycleSchema } from './cycles/cycle.schema';
import { CycleService } from './cycles/cycle.service';
import { FeedbackController } from './feedback/feedback.controller';
import {
  FeedbackCycleRepository,
  FeedbackRaterRepository,
  FeedbackResponseRepository,
  FeedbackSubjectRepository,
} from './feedback/feedback.repository';
import {
  FeedbackCycle,
  FeedbackCycleSchema,
  FeedbackRater,
  FeedbackRaterSchema,
  FeedbackResponse,
  FeedbackResponseSchema,
  FeedbackSubject,
  FeedbackSubjectSchema,
} from './feedback/feedback.schema';
import { FeedbackService } from './feedback/feedback.service';
import { GoalController } from './goals/goal.controller';
import { GoalCheckInRepository, GoalRepository } from './goals/goal.repository';
import {
  Goal,
  GoalCheckIn,
  GoalCheckInSchema,
  GoalSchema,
} from './goals/goal.schema';
import { GoalService } from './goals/goal.service';
import {
  DevelopmentPlan,
  DevelopmentPlanSchema,
  DevelopmentTemplate,
  DevelopmentTemplateSchema,
} from './plans/development-plan.schema';
import { DevelopmentPlanService } from './plans/development-plan.service';
import {
  ImprovementPlan,
  ImprovementPlanSchema,
} from './plans/improvement-plan.schema';
import { ImprovementPlanService } from './plans/improvement-plan.service';
import {
  PlanRequest,
  PlanRequestRepository,
  PlanRequestSchema,
} from './plans/plan-request.schema';
import {
  DevelopmentPlanController,
  ImprovementPlanController,
} from './plans/plan.controller';
import {
  DevelopmentPlanRepository,
  DevelopmentTemplateRepository,
  ImprovementPlanRepository,
} from './plans/plan.repository';
import { ReportController } from './reports/report.controller';
import { ReportScheduleRepository } from './reports/report.repository';
import { ReportSchedule, ReportScheduleSchema } from './reports/report.schema';
import { ReportService } from './reports/report.service';
import { QuestionSetService } from './settings/question-set.service';
import {
  PerformanceSettingsController,
  PerspectiveWeightController,
} from './settings/settings.controller';
import {
  CompetencyRepository,
  PerformanceSettingsRepository,
  QuestionSetRepository,
} from './settings/settings.repository';
import {
  Competency,
  CompetencySchema,
  PerformanceSettings,
  PerformanceSettingsSchema,
  QuestionSet,
  QuestionSetSchema,
} from './settings/settings.schema';
import { PerformanceSettingsService } from './settings/settings.service';
import { PerspectiveWeightService } from './settings/weight.service';
import { AccessService } from './shared/access/access.service';
import { ExportService } from './shared/access/export.service';
import { PerformanceGuard } from './shared/access/performance.guard';
import {
  PerformanceActivity,
  PerformanceActivitySchema,
} from './shared/activity/activity.schema';
import {
  ActivityRepository,
  ActivityService,
} from './shared/activity/activity.service';
import { JobsService, OnceRepository } from './shared/jobs/jobs.service';
import {
  PerformanceOnce,
  PerformanceOnceSchema,
} from './shared/jobs/once.schema';
import { PerformanceRetentionService } from './shared/jobs/retention.service';
import { NotifyService } from './shared/notify/notify.service';
import { PeopleRepository } from './shared/people/people.repository';
import { PeopleService } from './shared/people/people.service';

/**
 * One module, because the parts lean on each other: a cycle creates the
 * appraisals, goals feed their scores and calibration changes their bands.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Appeal.name, schema: AppealSchema },
      { name: Appraisal.name, schema: AppraisalSchema },
      { name: BandMove.name, schema: BandMoveSchema },
      { name: CalibrationSession.name, schema: CalibrationSessionSchema },
      { name: Competency.name, schema: CompetencySchema },
      { name: Cycle.name, schema: CycleSchema },
      { name: DevelopmentPlan.name, schema: DevelopmentPlanSchema },
      { name: DevelopmentTemplate.name, schema: DevelopmentTemplateSchema },
      { name: Discussion.name, schema: DiscussionSchema },
      { name: FeedbackCycle.name, schema: FeedbackCycleSchema },
      { name: FeedbackRater.name, schema: FeedbackRaterSchema },
      { name: FeedbackResponse.name, schema: FeedbackResponseSchema },
      { name: FeedbackSubject.name, schema: FeedbackSubjectSchema },
      { name: Goal.name, schema: GoalSchema },
      { name: GoalCheckIn.name, schema: GoalCheckInSchema },
      { name: ImprovementPlan.name, schema: ImprovementPlanSchema },
      { name: PerformanceActivity.name, schema: PerformanceActivitySchema },
      { name: PerformanceOnce.name, schema: PerformanceOnceSchema },
      { name: PerformanceSettings.name, schema: PerformanceSettingsSchema },
      { name: PlanRequest.name, schema: PlanRequestSchema },
      { name: QuestionSet.name, schema: QuestionSetSchema },
      { name: ReportSchedule.name, schema: ReportScheduleSchema },
      // Read through PeopleRepository
      { name: Employee.name, schema: EmployeeSchema },
      { name: EmployeeRequest.name, schema: EmployeeRequestSchema },
      { name: ExitTracking.name, schema: ExitTrackingSchema },
      { name: JobTitle.name, schema: JobTitleSchema },
      { name: Organization.name, schema: OrganizationSchema },
      {
        name: OrganizationDepartment.name,
        schema: OrganizationDepartmentSchema,
      },
      { name: Role.name, schema: RoleSchema },
      { name: User.name, schema: UserSchema },
      { name: UserRole.name, schema: UserRoleSchema },
    ]),
    EmailModule,
    NotificationModule,
  ],
  controllers: [
    AppraisalController,
    CalibrationController,
    CycleController,
    DevelopmentPlanController,
    FeedbackController,
    GoalController,
    ImprovementPlanController,
    PerformanceOverviewController,
    PerformanceSettingsController,
    PerspectiveWeightController,
    ReportController,
  ],
  providers: [
    AccessService,
    ActivityRepository,
    ActivityService,
    AppealRepository,
    AppraisalRepository,
    AppraisalService,
    BandMoveRepository,
    CompetencyRepository,
    CycleRepository,
    CycleService,
    DevelopmentPlanRepository,
    DevelopmentPlanService,
    DevelopmentTemplateRepository,
    DiscussionRepository,
    ExportService,
    FeedbackCycleRepository,
    FeedbackRaterRepository,
    FeedbackResponseRepository,
    FeedbackService,
    FeedbackSubjectRepository,
    GoalCheckInRepository,
    GoalRepository,
    GoalService,
    ImprovementPlanRepository,
    ImprovementPlanService,
    JobsService,
    NotifyService,
    OnceRepository,
    PeopleRepository,
    PeopleService,
    PerformanceGuard,
    PerformanceRetentionService,
    PerformanceSettingsRepository,
    PerformanceSettingsService,
    PerspectiveWeightService,
    PlanRequestRepository,
    QuestionSetRepository,
    QuestionSetService,
    ReleaseService,
    ReportScheduleRepository,
    ReportService,
    SessionRepository,
    SessionService,
  ],
})
export class PerformanceModule {}
