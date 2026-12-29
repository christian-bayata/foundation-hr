import * as Joi from 'joi';
import { KpiType } from '../shared/util/scoring';
import {
  changedNote,
  note,
  objectId,
  oneOf,
  paging,
  percent,
  query,
  text,
} from '../shared/util/validation';
import { SETTINGS_SECTIONS, SettingsSection } from './settings.defaults';

const flag = () => Joi.boolean();
const int = (min: number, max: number) =>
  Joi.number().integer().min(min).max(max);
const key = () =>
  Joi.string()
    .pattern(/^[a-z][a-z0-9_]{0,39}$/)
    .messages({
      'string.pattern.base':
        '{{#label}} must be lower case letters, digits and underscores',
    });
const listOf = (values: readonly string[]) =>
  Joi.array().items(oneOf(values)).unique();
const object = (keys: Joi.SchemaMap) => Joi.object(keys).min(1);

const totals100 =
  (field: string, what: string): Joi.CustomValidator =>
  (items: any[], helpers) => {
    const total = items.reduce((sum, item) => sum + item[field], 0);
    return Math.abs(total - 100) < 0.001
      ? items
      : helpers.message({
          custom: `${what} must total 100%. They total ${total}%.`,
        });
  };

export const bandsSchema = Joi.array()
  .items(
    Joi.object({
      key: key().required(),
      name: text(80).required(),
      minScore: percent().required(),
      guidePercent: percent().required(),
    }),
  )
  .min(3)
  .max(5)
  .unique('key')
  .unique('minScore')
  .custom((bands: { minScore: number }[], helpers) => {
    const lines = bands.map((band) => band.minScore);
    if (lines.some((line, i) => i > 0 && line >= lines[i - 1]!)) {
      return helpers.message({
        custom: 'Bands must run from the highest score to the lowest',
      });
    }
    return lines.at(-1) === 0
      ? bands
      : helpers.message({ custom: 'The lowest band must start at 0' });
  })
  .custom(totals100('guidePercent', 'The distribution guide'));

export const weightsSchema = Joi.object({
  goals: percent().required(),
  competencies: percent().required(),
  leadership: percent().required(),
}).custom((value, helpers) =>
  Math.abs(value.goals + value.competencies + value.leadership - 100) < 0.001
    ? value
    : helpers.message({ custom: 'Score weights must total 100%' }),
);

export const perspectivesSchema = Joi.array()
  .items(
    Joi.object({
      key: key().required(),
      name: text(80).required(),
      weight: percent().required(),
    }),
  )
  .min(1)
  .max(8)
  .unique('key')
  .custom(totals100('weight', 'Perspective weights'));

const behavioursSchema = (what: string) =>
  Joi.array()
    .items(
      Joi.object({
        key: key().required(),
        name: text(80).required(),
        description: text(300).allow('').default(''),
        weight: percent().required(),
      }),
    )
    .min(1)
    .max(12)
    .unique('key')
    .custom(totals100('weight', what));

const remarks = ['line_manager', 'hod', 'peers', 'direct_reports'] as const;
const period = Joi.object({
  years: int(1, 10).required(),
  countFrom: oneOf(['cycle_close', 'last_day']).required(),
  whenEnded: oneOf(['delete', 'anonymise']).required(),
});

export const STAGE_OWNERS = [
  'employee',
  'line_manager',
  'second_reviewer',
  'hod_panel',
  'committee',
  'performance_admin',
] as const;

export const SECTION_SCHEMAS: Record<SettingsSection, Joi.ObjectSchema> = {
  ratings: object({
    model: oneOf(['three_bands', 'four_bands', 'five_bands']),
    appliesTo: oneOf(['new_cycles', 'new_cycles_and_drafts']),
    bands: bandsSchema,
    employeeSees: Joi.object({
      bandName: flag(),
      numericScore: flag(),
      scoreBreakdown: flag(),
    }),
    weights: weightsSchema,
  }),
  workflow: object({
    selfAssessment: oneOf(['required', 'optional', 'off']),
    secondReviewer: oneOf(['hod_not_manager', 'any_hod', 'none']),
    approvalChain: oneOf(['manager_hod_arc', 'manager_hod']),
    overdueHandling: oneOf(['remind_then_escalate', 'remind_only', 'escalate']),
    stages: Joi.array()
      .items(
        Joi.object({
          key: key().required(),
          name: text(80).required(),
          owner: oneOf(STAGE_OWNERS).required(),
          days: int(1, 365).required(),
        }),
      )
      .min(1)
      .max(12)
      .unique('key'),
    committeeIds: Joi.array().items(objectId()).unique().max(20),
    committeeChairId: objectId().allow(null),
  }),
  general: object({
    objectives: Joi.object({
      setupWindowDays: int(1, 90),
      maxPerEmployee: int(1, 30).allow(null),
      employeesCreateOwn: flag(),
      managerApproves: flag(),
      approvedCanBeEdited: flag(),
      carryOver: flag(),
    }),
    appraisals: Joi.object({
      reminders: oneOf([
        'on_day',
        'three_days_then_on_day',
        'seven_days_then_on_day',
      ]),
      commentRequired: flag(),
      evidenceAllowed: flag(),
      reviewersSeeSelfAssessment: flag(),
    }),
    recommendations: Joi.object({
      whoCanRecommend: oneOf(['manager_only', 'manager_and_hod', 'hod_only']),
      visibleTo: oneOf(['hr_only', 'hr_and_reviewers']),
      available: listOf([
        'promotion',
        'salary_review',
        'training',
        'improvement_plan',
        'refer_to_hr',
      ]),
    }),
    ratingTags: Joi.array()
      .items(
        Joi.object({
          band: key().required(),
          name: text(80).required(),
          description: text(300).allow(''),
        }),
      )
      .unique('band'),
    exportConfig: Joi.object({
      finalScoreAndBand: flag(),
      attestation: flag(),
      exceptionalAchievements: flag(),
      nineBoxPosition: flag(),
      remarks: listOf(remarks),
      signatures: listOf(['line_manager', 'hod', 'committee']),
    }),
  }),
  bsc: object({
    kpiTypes: listOf(Object.values(KpiType)).min(1),
    weightCanExceed100: flag(),
    scoreCap: int(100, 200),
    employeesArrangeView: flag(),
    weightsSetBy: oneOf(['performance_admin', 'head_of_department']),
    weightsVaryBy: oneOf(['nothing', 'department', 'job_family']),
    /** Changed through settings/perspective-weights. */
    weightSets: Joi.any().strip(),
    perspectives: perspectivesSchema,
    formFields: Joi.object({
      description: flag(),
      measure: flag(),
      source: flag(),
      desiredResults: flag(),
    }),
    sources: Joi.array()
      .items(
        Joi.object({
          name: text(120).required(),
          needsEvidence: flag().default(false),
        }),
      )
      .unique('name'),
  }),
  okr: object({
    checkIn: oneOf(['weekly', 'every_two_weeks', 'monthly']),
    currency: Joi.string().uppercase().length(3),
    datesRequired: flag(),
    parentRequired: flag(),
    confidenceAtCheckIn: flag(),
    weightedObjectives: flag(),
    capAttainment: flag(),
    minObjectives: int(1, 20),
    maxObjectives: int(1, 20),
    minKeyResults: int(1, 10),
    maxKeyResults: int(1, 10),
  }),
  coreValues: object({
    scale: Joi.array()
      .items(
        Joi.object({
          value: int(0, 10).required(),
          name: text(80).required(),
          description: text(300).allow('').default(''),
          percent: percent().required(),
        }),
      )
      .min(3)
      .max(11)
      .unique('value'),
    values: behavioursSchema('Core values'),
    leadership: behavioursSchema('Leadership behaviours'),
    raters: listOf(['employee', 'line_manager', 'peers', 'direct_reports']).min(
      1,
    ),
  }),
  calibration: object({
    panelComposition: oneOf(['hod_and_admin', 'hod_only', 'hod_and_hr_lead']),
    maxSessionSize: int(2, 5000).allow(null),
    allowReopen: flag(),
    noteOutsideGuide: flag(),
    tolerance: int(0, 25),
    smallestSessionToCompare: int(5, 500),
    discuss: Joi.object({
      lowestBand: flag(),
      nearBandLine: flag(),
      nearBandPoints: Joi.number().min(0.1).max(10),
      selfRatingGap: flag(),
      selfRatingGapPoints: int(1, 100),
      movedTwoBands: flag(),
      listDaysBefore: int(0, 30),
    }),
    compareManagersFrom: int(5, 50),
  }),
  feedback360: object({
    nominations: oneOf([
      'employee_nominates',
      'manager_nominates',
      'hr_nominates',
    ]),
    minReportResponses: int(4, 20),
    minGroupResponses: int(3, 10),
    defaultQuestionSetId: objectId().allow(null),
    relationships: listOf([
      'line_manager',
      'peer',
      'direct_report',
      'cross_functional',
    ]).min(1),
    anonymity: oneOf(['except_line_manager', 'all_hidden']),
    release: oneOf(['after_manager_review', 'with_final_results']),
  }),
  improvementPlans: object({
    lengthDays: Joi.number().valid(30, 60, 90),
    checkInEveryDays: Joi.number().valid(7, 14, 30),
    requireSupport: flag(),
    acknowledgeWithinWorkingDays: int(1, 20),
    nudgeLateCheckIns: flag(),
    escalateAfterDays: int(1, 30),
    allowExtension: flag(),
    maxExtensionDays: int(1, 90),
    keepRecordMonths: int(1, 120),
  }),
  developmentPlans: object({
    visibility: oneOf(['manager_and_hr', 'manager_only']),
    suggestAfter360: flag(),
    remindAfterDays: int(14, 365),
    allowPrivate: flag(),
    countTrainingNeeds: flag(),
    allowSupportOffers: flag(),
    continueDuringImprovementPlan: flag(),
    keepFinished: flag(),
  }),
  visibility: object({
    employeeSees: oneOf(['final_rating_and_reason', 'final_rating']),
    managerSees: oneOf(['full_scores', 'bands_only']),
    calibrationNotes: oneOf(['admin_and_panel', 'admin_panel_and_hr_lead']),
    secondReviewerSees: oneOf(['appraisal_only', 'appraisal_and_session']),
    restrictedExportsNeedHrLead: flag(),
    logExports: flag(),
    watermarkPdfs: flag(),
  }),
  retention: object({ appraisals: period, evidence: period, feedback: period }),
  notifications: object({
    cycleOpened: flag(),
    stageDeadline: flag(),
    appraisalSubmitted: flag(),
    calibrationScheduled: flag(),
    resultsPublished: flag(),
    planNotAcknowledged: flag(),
  }),
  nineBox: object({
    performanceFrom: oneOf(['calibrated_band', 'weighted_score']),
    potentialSetBy: oneOf([
      'line_manager',
      'manager_and_second_reviewer',
      'calibration_panel',
    ]),
    boxes: Joi.array()
      .length(9)
      .items(
        Joi.object({
          performance: oneOf(['low', 'medium', 'high']).required(),
          potential: oneOf(['low', 'medium', 'high']).required(),
          name: text(60).required(),
          action: text(200).required(),
        }),
      )
      .unique(
        (a, b) =>
          a.performance === b.performance && a.potential === b.potential,
      ),
  }),
};

export const sectionQuery = query({
  section: oneOf(SETTINGS_SECTIONS).required(),
});
export const retrieveSettingsQuery = query({
  section: oneOf(SETTINGS_SECTIONS),
});

const question = {
  text: text(500),
  type: oneOf(['rating', 'written']),
  competencyId: objectId().allow(null),
  required: flag(),
};
export const questionSetQuery = query({
  ...paging,
  status: oneOf(['draft', 'published', 'archived']),
});
export const addQuestionSetBody = Joi.object({
  name: text(120).required(),
  description: note(500),
  questions: Joi.array()
    .items(
      Joi.object({
        text: question.text.required(),
        type: question.type.required(),
        competencyId: question.competencyId.default(null),
        required: question.required.default(true),
      }),
    )
    .max(50)
    .default([]),
});
export const updateQuestionSetBody = Joi.object({
  name: text(120),
  description: changedNote(500),
}).min(1);
export const addQuestionBody = Joi.object({
  text: question.text.required(),
  type: question.type.required(),
  competencyId: question.competencyId.default(null),
  required: question.required.default(true),
});
export const updateQuestionBody = Joi.object({
  ...question,
  position: int(0, 49),
}).min(1);
export const addCompetencyBody = Joi.object({
  name: text(80).required(),
  description: note(300),
});

const weightTarget = {
  departmentId: objectId(),
  jobFamily: text(80),
};
export const saveWeightsBody = Joi.object({
  ...weightTarget,
  jobTitleCodes: Joi.array()
    .items(text(50))
    .min(1)
    .max(200)
    .unique()
    .when('jobFamily', {
      is: Joi.exist(),
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  weights: Joi.object()
    .pattern(key(), percent())
    .required()
    .custom((weights: Record<string, number>, helpers) => {
      const total = Object.values(weights).reduce((sum, item) => sum + item, 0);
      return Math.abs(total - 100) < 0.001
        ? weights
        : helpers.message({
            custom: `Perspective weights must total 100%. They total ${total}%.`,
          });
    }),
}).xor('departmentId', 'jobFamily');
export const weightTargetQuery = query(weightTarget).xor(
  'departmentId',
  'jobFamily',
);
