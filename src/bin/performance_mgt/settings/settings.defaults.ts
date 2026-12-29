import { Band, KpiType, ScoreWeights } from '../shared/util/scoring';

export interface StageTemplate {
  key: string;
  name: string;
  owner: string;
  days: number;
}

/** Scorecard weights for one department or one job family. */
export interface WeightSet {
  departmentId: string | null;
  jobFamily: string | null;
  /** The job titles that make up the family. */
  jobTitleCodes: string[];
  weights: Record<string, number>;
}

/** The product defaults, taken from the performance settings design. */
export const DEFAULT_SETTINGS = {
  ratings: {
    model: 'four_bands',
    appliesTo: 'new_cycles',
    bands: [
      {
        key: 'outstanding',
        name: 'Outstanding performance',
        minScore: 85,
        guidePercent: 15,
      },
      {
        key: 'exceeds',
        name: 'Exceeds expectations',
        minScore: 65,
        guidePercent: 25,
      },
      {
        key: 'meets',
        name: 'Meets expectations',
        minScore: 45,
        guidePercent: 50,
      },
      {
        key: 'improvement',
        name: 'Improvement needed',
        minScore: 0,
        guidePercent: 10,
      },
    ] as Band[],
    employeeSees: { bandName: true, numericScore: true, scoreBreakdown: false },
    weights: { goals: 60, competencies: 25, leadership: 15 } as ScoreWeights,
  },
  workflow: {
    selfAssessment: 'required',
    secondReviewer: 'hod_not_manager',
    approvalChain: 'manager_hod_arc',
    overdueHandling: 'remind_then_escalate',
    stages: [
      {
        key: 'goal_setting',
        name: 'Goal setting',
        owner: 'employee',
        days: 14,
      },
      {
        key: 'self_assessment',
        name: 'Self-assessment',
        owner: 'employee',
        days: 12,
      },
      {
        key: 'manager_review',
        name: 'Manager review',
        owner: 'line_manager',
        days: 39,
      },
      { key: 'calibration', name: 'Calibration', owner: 'hod_panel', days: 21 },
      {
        key: 'final_sign_off',
        name: 'Final sign-off',
        owner: 'committee',
        days: 18,
      },
      {
        key: 'results_published',
        name: 'Results published',
        owner: 'performance_admin',
        days: 1,
      },
    ] as StageTemplate[],
    /** The appraisal review committee. Set once, used by every cycle. */
    committeeIds: [] as string[],
    committeeChairId: null as string | null,
  },
  general: {
    objectives: {
      setupWindowDays: 14,
      maxPerEmployee: 7 as number | null,
      employeesCreateOwn: true,
      managerApproves: true,
      approvedCanBeEdited: true,
      carryOver: false,
    },
    appraisals: {
      reminders: 'three_days_then_on_day',
      commentRequired: true,
      evidenceAllowed: true,
      reviewersSeeSelfAssessment: true,
    },
    recommendations: {
      whoCanRecommend: 'manager_and_hod',
      visibleTo: 'hr_and_reviewers',
      available: [
        'promotion',
        'salary_review',
        'training',
        'improvement_plan',
        'refer_to_hr',
      ],
    },
    ratingTags: [
      {
        band: 'outstanding',
        name: 'Outstanding performer',
        description: 'Above target on most objectives, with few gaps',
      },
      {
        band: 'exceeds',
        name: 'Strong performer',
        description: 'Met every target and went past some',
      },
      {
        band: 'meets',
        name: 'On track',
        description: 'Met most targets to an acceptable level',
      },
      {
        band: 'improvement',
        name: 'Developing performer',
        description: 'Missed some key objectives, with room to improve',
      },
    ],
    exportConfig: {
      finalScoreAndBand: true,
      attestation: true,
      exceptionalAchievements: true,
      nineBoxPosition: false,
      remarks: ['line_manager', 'hod'],
      signatures: ['line_manager', 'hod'],
    },
  },
  bsc: {
    kpiTypes: Object.values(KpiType) as string[],
    weightCanExceed100: false,
    /** The most a KPI can score, in percent. 100 means no credit above target. */
    scoreCap: 100,
    employeesArrangeView: true,
    weightsSetBy: 'performance_admin',
    weightsVaryBy: 'nothing',
    weightSets: [] as WeightSet[],
    perspectives: [
      { key: 'financial', name: 'Financial', weight: 35 },
      { key: 'customer', name: 'Customer', weight: 25 },
      { key: 'internal_process', name: 'Internal process', weight: 20 },
      { key: 'learning_and_growth', name: 'Learning and growth', weight: 20 },
    ],
    formFields: {
      description: true,
      measure: true,
      source: true,
      desiredResults: false,
    },
    sources: [
      { name: 'Finance, audited reports', needsEvidence: false },
      { name: 'CRM', needsEvidence: false },
      { name: 'HR records', needsEvidence: false },
      { name: 'Entered by hand', needsEvidence: true },
    ],
  },
  okr: {
    checkIn: 'weekly',
    currency: 'NGN',
    datesRequired: true,
    parentRequired: true,
    confidenceAtCheckIn: true,
    weightedObjectives: false,
    capAttainment: true,
    minObjectives: 3,
    maxObjectives: 5,
    minKeyResults: 2,
    maxKeyResults: 5,
  },
  coreValues: {
    scale: [
      {
        value: 1,
        name: 'Developing',
        description: 'Missed some key expectations and needs support',
        percent: 20,
      },
      {
        value: 2,
        name: 'Emerging',
        description: 'Met most expectations to an acceptable level',
        percent: 40,
      },
      {
        value: 3,
        name: 'Solid',
        description: 'Met every expectation',
        percent: 60,
      },
      {
        value: 4,
        name: 'Outstanding',
        description: 'Met every expectation and passed some',
        percent: 80,
      },
      {
        value: 5,
        name: 'Exceptional',
        description: 'Consistently above every expectation',
        percent: 100,
      },
    ],
    values: [
      {
        key: 'ownership',
        name: 'Ownership',
        description: 'Takes the outcome, not the task',
        weight: 25,
      },
      {
        key: 'collaboration',
        name: 'Collaboration',
        description: 'Works across teams without being asked',
        weight: 25,
      },
      {
        key: 'craft',
        name: 'Craft',
        description: 'Raises the standard of the work around them',
        weight: 20,
      },
      {
        key: 'communication',
        name: 'Communication',
        description: 'Writes and speaks so others can act',
        weight: 15,
      },
      {
        key: 'judgement',
        name: 'Judgement',
        description: 'Makes good calls with incomplete information',
        weight: 15,
      },
    ],
    leadership: [
      {
        key: 'leads_others',
        name: 'Leads others',
        description: 'Sets direction and helps people grow',
        weight: 100,
      },
    ],
    raters: ['employee', 'line_manager'],
  },
  calibration: {
    panelComposition: 'hod_and_admin',
    maxSessionSize: 300 as number | null,
    allowReopen: true,
    noteOutsideGuide: true,
    tolerance: 3,
    smallestSessionToCompare: 50,
    /** Who goes on the list to discuss. */
    discuss: {
      lowestBand: true,
      nearBandLine: true,
      nearBandPoints: 1,
      selfRatingGap: true,
      selfRatingGapPoints: 15,
      movedTwoBands: true,
      listDaysBefore: 3,
    },
    compareManagersFrom: 5,
  },
  feedback360: {
    nominations: 'employee_nominates',
    minReportResponses: 5,
    minGroupResponses: 3,
    defaultQuestionSetId: null as string | null,
    relationships: [
      'line_manager',
      'peer',
      'direct_report',
      'cross_functional',
    ],
    anonymity: 'except_line_manager',
    release: 'after_manager_review',
  },
  improvementPlans: {
    lengthDays: 60,
    checkInEveryDays: 14,
    requireSupport: true,
    acknowledgeWithinWorkingDays: 5,
    nudgeLateCheckIns: true,
    escalateAfterDays: 7,
    allowExtension: true,
    maxExtensionDays: 30,
    keepRecordMonths: 12,
  },
  developmentPlans: {
    visibility: 'manager_and_hr',
    suggestAfter360: true,
    remindAfterDays: 90,
    allowPrivate: true,
    countTrainingNeeds: true,
    allowSupportOffers: true,
    continueDuringImprovementPlan: true,
    keepFinished: true,
  },
  visibility: {
    employeeSees: 'final_rating_and_reason',
    managerSees: 'full_scores',
    calibrationNotes: 'admin_and_panel',
    secondReviewerSees: 'appraisal_only',
    restrictedExportsNeedHrLead: true,
    logExports: true,
    watermarkPdfs: true,
  },
  retention: {
    appraisals: { years: 7, countFrom: 'cycle_close', whenEnded: 'delete' },
    evidence: { years: 3, countFrom: 'cycle_close', whenEnded: 'delete' },
    feedback: { years: 2, countFrom: 'cycle_close', whenEnded: 'delete' },
  },
  notifications: {
    cycleOpened: true,
    stageDeadline: true,
    appraisalSubmitted: true,
    calibrationScheduled: true,
    resultsPublished: true,
    planNotAcknowledged: true,
  },
  nineBox: {
    performanceFrom: 'calibrated_band',
    potentialSetBy: 'manager_and_second_reviewer',
    boxes: [
      {
        performance: 'low',
        potential: 'high',
        name: 'Enigma',
        action: 'Find what is blocking them',
      },
      {
        performance: 'medium',
        potential: 'high',
        name: 'Growth employee',
        action: 'Stretch and develop',
      },
      {
        performance: 'high',
        potential: 'high',
        name: 'Star',
        action: 'Retain and promote',
      },
      {
        performance: 'low',
        potential: 'medium',
        name: 'Dilemma',
        action: 'Coach closely',
      },
      {
        performance: 'medium',
        potential: 'medium',
        name: 'Core player',
        action: 'Keep growing',
      },
      {
        performance: 'high',
        potential: 'medium',
        name: 'High performer',
        action: 'Reward and widen scope',
      },
      {
        performance: 'low',
        potential: 'low',
        name: 'Risk',
        action: 'Discuss an improvement plan',
      },
      {
        performance: 'medium',
        potential: 'low',
        name: 'Effective',
        action: 'Recognise steady work',
      },
      {
        performance: 'high',
        potential: 'low',
        name: 'Trusted professional',
        action: 'Keep their expertise',
      },
    ],
  },
};

export type Settings = typeof DEFAULT_SETTINGS;
export type SettingsSection = keyof Settings;
export const SETTINGS_SECTIONS = Object.keys(
  DEFAULT_SETTINGS,
) as SettingsSection[];
