import type { EmailTemplate, Fields } from './email.types';

/** Areas of the product, and the colour each one uses. */
export const EMAIL_GROUPS = {
  AC: { name: 'Account and security', tone: 'blue' },
  BL: { name: 'Company setup and billing', tone: 'blue' },
  MK: { name: 'Website, demos and news', tone: 'orange' },
  JN: { name: 'Joining the company', tone: 'orange' },
  PD: { name: 'Personal details and documents', tone: 'blue' },
  LV: { name: 'Leave and time', tone: 'teal' },
  PY: { name: 'Payslips', tone: 'orange' },
  RQ: { name: 'Requests and approvals', tone: 'blue' },
  GL: { name: 'Goals', tone: 'teal' },
  AP: { name: 'Appraisals', tone: 'teal' },
  FB: { name: '360 feedback', tone: 'teal' },
  PP: { name: 'Improvement and development plans', tone: 'teal' },
  CR: { name: 'Courses', tone: 'orange' },
  EX: { name: 'Leaving the company', tone: 'blue' },
  CO: { name: 'Company news and moments', tone: 'red' },
  DG: { name: 'Summaries', tone: 'blue' },
} as const;

/**
 * What each email needs. Values in its subject, heading or button must be
 * given; the others may be null, which leaves out the sentence or row.
 */
export interface EmailFields {
  'AC-01': Fields<never, 'email' | 'link_life', never>;
  'AC-02': Fields<never, never, never>;
  'AC-03': Fields<'inviter', 'role' | 'email' | 'invite_life', never>;
  'AC-04': Fields<never, 'email' | 'invite_end', never>;
  'AC-05': Fields<'invite_end', never, 'invite_end_short'>;
  'AC-06': Fields<never, 'link_life' | 'email', never>;
  'AC-07': Fields<never, 'changed_at' | 'device', never>;
  'AC-08': Fields<never, 'unlock_time', never>;
  'AC-09': Fields<never, 'device' | 'place' | 'login_at', never>;
  'AC-10': Fields<never, 'phone_end' | 'changed_at', never>;
  'AC-11': Fields<'code', never, never>;
  'AC-12': Fields<
    never,
    'changed_by' | 'old_role' | 'new_role' | 'changed_at',
    never
  >;
  'BL-01': Fields<'steps_left', 'steps_done', never>;
  'BL-02': Fields<'imported' | 'failed', 'file_name', never>;
  'BL-03': Fields<never, 'export_name' | 'requested_at' | 'expires_at', never>;
  'BL-04': Fields<
    'period',
    'amount' | 'plan' | 'card' | 'invoice_number',
    never
  >;
  'BL-05': Fields<
    never,
    'grace_end' | 'amount' | 'card' | 'retry_date',
    'grace_end_short'
  >;
  'BL-06': Fields<'grace_end', 'tries' | 'amount', 'grace_end_short'>;
  'BL-07': Fields<never, 'card' | 'card_end' | 'next_payment', never>;
  'BL-08': Fields<
    never,
    'old_plan' | 'new_plan' | 'start_date' | 'new_price' | 'changed_by',
    never
  >;
  'BL-09': Fields<'used' | 'limit', 'joiners', never>;
  'BL-10': Fields<'renew_date', 'plan' | 'limit' | 'amount', never>;
  'BL-11': Fields<never, 'data_until', never>;
  'MK-01': Fields<'demo_date', 'demo_time' | 'host', 'demo_date_short'>;
  'MK-02': Fields<'demo_time', 'demo_date', 'demo_time_short'>;
  'MK-03': Fields<
    never,
    'main_problem' | 'next_step_1' | 'next_step_2' | 'next_step_3',
    never
  >;
  'MK-04': Fields<never, never, never>;
  'MK-05': Fields<never, 'answer_by' | 'message', never>;
  'MK-06': Fields<
    'subject_line' | 'headline' | 'cta_label',
    'intro' | 'article_1' | 'article_2' | 'article_3',
    never
  >;
  'MK-07': Fields<'feature', 'feature_line' | 'feature_text', never>;
  'MK-08': Fields<'date' | 'hours', 'start' | 'end', never>;
  'MK-09': Fields<
    'status' | 'problem',
    'status_line' | 'started_at' | 'ended_at' | 'affected' | 'what_happened',
    never
  >;
  'MK-10': Fields<'document' | 'start_date', 'change_1' | 'change_2', never>;
  'JN-01': Fields<never, 'job_title' | 'start_date' | 'sign_by', never>;
  'JN-02': Fields<'sign_by', 'hr_name', 'sign_by_short'>;
  'JN-03': Fields<
    'employee' | 'decision',
    'job_title' | 'start_date' | 'manager',
    never
  >;
  'JN-04': Fields<'steps_left' | 'start_date', never, never>;
  'JN-05': Fields<never, 'hr_name' | 'item' | 'note', never>;
  'JN-06': Fields<never, 'hr_name' | 'start_date', never>;
  'JN-07': Fields<
    'start_day',
    'arrival_time' | 'address' | 'manager' | 'laptop_place',
    'start_day_short'
  >;
  'JN-08': Fields<never, 'welcome_message', never>;
  'JN-09': Fields<
    'employee' | 'start_date' | 'employee_first',
    'tasks_left' | 'job_title' | 'arrival',
    never
  >;
  'JN-10': Fields<
    'employee' | 'task',
    'due_date' | 'start_date' | 'job_title' | 'asked_by',
    'task_lower' | 'due_date_short'
  >;
  'JN-11': Fields<
    'employee',
    'check_by' | 'start_date' | 'documents',
    'check_by_short'
  >;
  'JN-12': Fields<never, 'hr_name' | 'job_title', never>;
  'JN-13': Fields<
    'employee' | 'end_date',
    'decide_by' | 'start_date',
    'end_date_short'
  >;
  'JN-14': Fields<never, 'confirmed_from', never>;
  'JN-15': Fields<never, 'manager' | 'old_end' | 'new_end', never>;
  'PD-01': Fields<
    never,
    'bank' | 'account_end' | 'changed_at' | 'first_pay',
    never
  >;
  'PD-02': Fields<never, 'first_pay' | 'bank' | 'account_end', never>;
  'PD-03': Fields<'field', 'changed_by' | 'start_date', never>;
  'PD-04': Fields<'document', 'sign_by' | 'reading_time', 'sign_by_short'>;
  'PD-05': Fields<
    'days_left' | 'document',
    'sign_by',
    'document_short' | 'sign_by_short'
  >;
  'PD-06': Fields<'document' | 'end_date', never, 'document_lower'>;
  'PD-07': Fields<'total', 'expiring' | 'missing' | 'first_date', never>;
  'PD-08': Fields<never, 'change_type' | 'effective_date' | 'answer_by', never>;
  'PD-09': Fields<
    'start_date',
    'new_job' | 'department' | 'manager',
    'start_date_short'
  >;
  'LV-01': Fields<
    'employee' | 'dates',
    | 'working_days'
    | 'cover'
    | 'leave_type'
    | 'cover_status'
    | 'others_away'
    | 'note',
    'dates_short' | 'working_days_short'
  >;
  'LV-02': Fields<
    'dates',
    'back_on' | 'cover' | 'days_left' | 'manager_note' | 'manager',
    'dates_short' | 'back_on_short'
  >;
  'LV-03': Fields<
    'dates',
    'manager' | 'leave_type' | 'working_days' | 'reason',
    'dates_short'
  >;
  'LV-04': Fields<
    'employee' | 'dates',
    'cover_note',
    'employee_short' | 'dates_short'
  >;
  'LV-05': Fields<
    'employee' | 'action' | 'dates',
    'next' | 'old_dates' | 'new_dates',
    never
  >;
  'LV-06': Fields<'employee', 'back_on' | 'dates', 'back_on_short'>;
  'LV-07': Fields<'cover', 'start_date', 'cover_short'>;
  'LV-08': Fields<
    'days' | 'expiry',
    'carry' | 'left' | 'carry_expiry',
    'expiry_short'
  >;
  'LV-09': Fields<'day', 'fix_by' | 'date' | 'clock_in', 'fix_by_short'>;
  'LV-10': Fields<'holiday' | 'date', 'open_on', 'date_short'>;
  'PY-01': Fields<'month', never, never>;
  'PY-02': Fields<'month', never, 'month_short'>;
  'PY-03': Fields<never, 'month', 'month_short'>;
  'PY-04': Fields<'year', never, never>;
  'RQ-01': Fields<
    'employee' | 'request',
    'due_date' | 'request_id' | 'next_approver',
    'request_lower' | 'due_date_short'
  >;
  'RQ-02': Fields<
    'request' | 'employee',
    'days_left' | 'since' | 'due_date' | 'escalates_to',
    'request_short'
  >;
  'RQ-03': Fields<
    'request' | 'employee',
    'skipped' | 'limit' | 'due_date',
    'request_short'
  >;
  'RQ-04': Fields<
    'approver' | 'approver_first',
    'request' | 'question',
    'approver_short' | 'request_short'
  >;
  'RQ-05': Fields<
    'approver' | 'request',
    'next_approver',
    'approver_short' | 'request_short'
  >;
  'RQ-06': Fields<
    'request',
    'what_next' | 'approver',
    'request_lower' | 'what_next_short'
  >;
  'RQ-07': Fields<
    'request',
    'approver' | 'reason' | 'retry_text',
    'request_short'
  >;
  'RQ-08': Fields<'letter', 'addressed_to' | 'signed_by', 'letter_lower'>;
  'RQ-09': Fields<
    'approver' | 'end_date',
    'waiting' | 'start_date',
    'end_date_short'
  >;
  'RQ-10': Fields<never, 'due_date', 'due_date_short'>;
  'RQ-11': Fields<'request_id', never, never>;
  'GL-01': Fields<
    'cycle',
    'manager' | 'due_date',
    'manager_short' | 'due_date_short'
  >;
  'GL-02': Fields<
    'employee' | 'goal_count',
    'weight_total' | 'due_date',
    never
  >;
  'GL-03': Fields<never, 'manager' | 'goal_count', never>;
  'GL-04': Fields<'manager', 'goal' | 'note', 'manager_short'>;
  'GL-05': Fields<never, 'last_update' | 'goal_count', never>;
  'GL-06': Fields<never, 'goal' | 'change' | 'changed_by' | 'manager', never>;
  'AP-01': Fields<
    'cycle',
    'self_dates' | 'manager_dates' | 'result_date',
    never
  >;
  'AP-02': Fields<never, 'due_date' | 'duration', 'due_date_short'>;
  'AP-03': Fields<'days_left', 'answers_left' | 'due_date', never>;
  'AP-04': Fields<'new_date', 'hr_name' | 'manager', 'new_date_short'>;
  'AP-05': Fields<
    'employee',
    'due_date' | 'sent_at' | 'reviews_left',
    'due_date_short'
  >;
  'AP-06': Fields<
    'reviews_left' | 'due_date',
    'admin_note' | 'not_opened' | 'started',
    'due_date_short'
  >;
  'AP-07': Fields<'employee', 'manager' | 'due_date', never>;
  'AP-08': Fields<'second_reviewer', 'employee' | 'due_date', never>;
  'AP-09': Fields<
    'session' | 'session_date',
    'people' | 'session_time' | 'facilitator',
    'session_date_short'
  >;
  'AP-10': Fields<'session', 'due_date' | 'signed', 'due_date_short'>;
  'AP-11': Fields<
    never,
    'result_date' | 'team_size' | 'changed',
    'result_date_short'
  >;
  'AP-12': Fields<
    never,
    'cycle' | 'manager' | 'manager_first' | 'talk_date' | 'answer_by',
    never
  >;
  'AP-13': Fields<never, 'manager_first' | 'talk_date' | 'answer_by', never>;
  'AP-14': Fields<never, 'answer_by', 'answer_by_short'>;
  'AP-15': Fields<
    never,
    'decide_by' | 'sent_at' | 'takeback_by',
    'decide_by_short'
  >;
  'AP-16': Fields<never, 'decide_by' | 'assigned_by', 'decide_by_short'>;
  'AP-17': Fields<never, 'decider', never>;
  'AP-18': Fields<
    'cycle',
    'change_line' | 'stage' | 'old_date' | 'new_date' | 'reason',
    never
  >;
  'AP-19': Fields<never, 'asked_by' | 'employee' | 'due_date', never>;
  'FB-01': Fields<
    never,
    'min_raters' | 'due_date' | 'manager',
    'due_date_short'
  >;
  'FB-02': Fields<'employee' | 'raters', 'due_date', 'due_date_short'>;
  'FB-03': Fields<
    'employee',
    'duration' | 'due_date' | 'anonymity',
    'due_date_short'
  >;
  'FB-04': Fields<'employee' | 'due_date', 'duration' | 'admin_note', never>;
  'FB-05': Fields<'employee', never, never>;
  'FB-06': Fields<never, 'manager' | 'talk_date', 'manager_short'>;
  'FB-07': Fields<
    'employee',
    'employee_first' | 'release_date',
    'release_date_short'
  >;
  'FB-08': Fields<never, never, never>;
  'PP-01': Fields<never, 'due_date' | 'manager', 'due_date_short'>;
  'PP-02': Fields<never, 'due_date', never>;
  'PP-03': Fields<'manager', 'meeting_time' | 'meeting_date' | 'place', never>;
  'PP-04': Fields<never, 'manager' | 'new_end', never>;
  'PP-05': Fields<never, 'manager' | 'closed_at', never>;
  'PP-06': Fields<
    'hr_name',
    'meeting_date' | 'meeting_time' | 'manager' | 'place',
    'meeting_date_short'
  >;
  'PP-07': Fields<never, 'request_id', never>;
  'PP-08': Fields<never, 'note' | 'assigned_by' | 'template' | 'dates', never>;
  'PP-09': Fields<'employee', 'goal_count' | 'help_needed', never>;
  'PP-10': Fields<never, 'last_update', never>;
  'CR-01': Fields<
    'course',
    'due_date' | 'reason' | 'duration',
    'due_date_short'
  >;
  'CR-02': Fields<
    'course' | 'due_date' | 'lessons_left',
    never,
    'due_date_short'
  >;
  'CR-03': Fields<'course', 'score' | 'valid_until', never>;
  'CR-04': Fields<'course', 'pass_mark' | 'score', never>;
  'CR-05': Fields<'course', 'end_date' | 'duration', never>;
  'EX-01': Fields<never, 'manager' | 'sent_at' | 'last_day', never>;
  'EX-02': Fields<'employee', 'last_day' | 'notice' | 'due_date', never>;
  'EX-03': Fields<'last_day', 'steps' | 'manager', 'last_day_short'>;
  'EX-04': Fields<
    'step',
    'due_date' | 'step_text' | 'steps_done',
    'step_lower' | 'due_date_short'
  >;
  'EX-05': Fields<
    'meeting_date' | 'meeting_time',
    'hr_name',
    'meeting_date_short'
  >;
  'EX-06': Fields<'employee', 'items' | 'due_date', 'due_date_short'>;
  'EX-07': Fields<
    'last_day' | 'task' | 'employee',
    'task_date' | 'asked_by',
    'task_lower'
  >;
  'EX-08': Fields<never, 'pay_date' | 'bank' | 'account_end', never>;
  'EX-09': Fields<never, 'access_end' | 'read_only', never>;
  'EX-10': Fields<'end_date', 'next_step' | 'manager', 'end_date_short'>;
  'EX-11': Fields<'employee' | 'end_date', 'decide_by', 'end_date_short'>;
  'EX-12': Fields<never, 'hr_name' | 'read_only', never>;
  'CO-01': Fields<
    'announcement_title',
    'summary' | 'announcement_text' | 'sign_off' | 'sender',
    never
  >;
  'CO-02': Fields<
    'policy',
    'start_date' | 'change_1' | 'change_2' | 'confirm_line',
    'policy_lower'
  >;
  'CO-03': Fields<
    'event' | 'event_date',
    'event_time' | 'place' | 'answer_by',
    'event_date_short'
  >;
  'CO-04': Fields<never, 'birthday_message' | 'sign_off', never>;
  'CO-05': Fields<'years', 'join_date' | 'anniversary_message', never>;
  'CO-06': Fields<'employee' | 'moment', 'date', 'employee_short'>;
  'DG-01': Fields<
    'total',
    | 'first_task'
    | 'task_1'
    | 'due_1'
    | 'task_2'
    | 'due_2'
    | 'task_3'
    | 'due_3'
    | 'task_4'
    | 'due_4',
    never
  >;
  'DG-02': Fields<
    never,
    'waiting' | 'away' | 'reviews_left' | 'joiners',
    never
  >;
  'DG-03': Fields<
    'open_requests',
    'late' | 'joiners' | 'leavers' | 'expiring' | 'tasks',
    never
  >;
  'DG-04': Fields<
    'cycle' | 'done' | 'week',
    'late' | 'stage' | 'stage_end',
    never
  >;
}

export type EmailId = keyof EmailFields;

/**
 * Every Foundation HR email. {field|Example} is replaced with the real value;
 * the example is only there to show what belongs in it and is never sent.
 */
export const EMAIL_CATALOGUE: Record<EmailId, EmailTemplate> = {
  'AC-01': {
    name: 'Confirm your email address',
    sentTo: 'Person signing up a company',
    sentWhen: 'A company account is created',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Confirm your email address',
    preview: 'One click and your company account is ready.',
    heading: 'Confirm your email address',
    blocks: [
      'You signed up {company|Foundation} for Foundation HR with {email|olusayo@foundation.com}. Confirm that this address is yours to carry on.',
      {
        note: 'The link works for {link_life|24 hours}. If you did not sign up, ignore this email and no account is made.',
      },
    ],
    button: 'Confirm email address',
  },
  'AC-02': {
    name: 'Welcome, company account ready',
    sentTo: 'Person who signed up the company',
    sentWhen: 'The email address is confirmed',
    group: 'AC',
    kind: 'always',
    look: 'hr-lead',
    subject: 'Welcome to Foundation HR',
    preview: 'Four things to set up first.',
    heading: 'Welcome to Foundation HR, {first_name|Olusayo}',
    blocks: [
      '{company|Foundation} is ready. Most companies start with these four steps, in this order.',
      {
        steps: [
          'Add your company details and logo',
          'Add your departments and job titles',
          'Bring in your people, one by one or from a CSV file',
          'Choose who else can manage HR',
        ],
      },
    ],
    button: 'Set up your company',
  },
  'AC-03': {
    name: 'You are now an admin',
    sentTo: 'New admin',
    sentWhen: 'An admin is added in Access control',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: '{inviter|Olusayo Jobi} made you an admin of {company|Foundation}',
    preview: 'Accept to manage HR for your company.',
    heading: 'You can now help manage {company|Foundation}',
    blocks: [
      '{inviter|Olusayo Jobi} added you as an admin on Foundation HR.',
      {
        facts: [
          ['Role', '{role|HR admin}'],
          ['Company', '{company|Foundation}'],
          ['Log in with', '{email|dolapo.sanni@foundation.com}'],
        ],
      },
      { note: 'The invitation works for {invite_life|7 days}.' },
    ],
    button: 'Accept invitation',
  },
  'AC-04': {
    name: 'Employee invitation',
    sentTo: 'New or existing employee',
    sentWhen: 'HR adds the employee, or sends a new invitation',
    group: 'AC',
    kind: 'always',
    look: 'team-chat',
    subject: '{company|Foundation} invited you to Foundation HR',
    preview: 'Set a password to get started.',
    heading: 'Your place at {company|Foundation} is ready',
    blocks: [
      'Foundation HR is where you find your payslips, leave, goals and documents. Set a password to open your account.',
      {
        facts: [
          ['Log in with', '{email|olivia.rhye@foundation.com}'],
          ['Invitation ends', '{invite_end|28 December 2026}'],
        ],
      },
      'Too late? Ask HR for a new invitation.',
    ],
    button: 'Set my password',
  },
  'AC-05': {
    name: 'Invitation ends soon',
    sentTo: 'Invited person who has not started',
    sentWhen: '2 days before the invitation ends',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Your invitation ends on {invite_end_short|28 December}',
    preview: 'Set your password before then.',
    heading: 'Your invitation ends soon',
    blocks: [
      'You have not opened your {company|Foundation} account yet. The invitation ends on {invite_end|28 December 2026}. After that, HR has to send you a new one.',
    ],
    button: 'Set my password',
  },
  'AC-06': {
    name: 'Reset your password',
    sentTo: 'Anyone who asks for a reset',
    sentWhen: '“Forgot your password?” is used',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Reset your password',
    preview: 'The link works for {link_life|30 minutes}.',
    heading: 'Set a new password',
    blocks: [
      'Someone asked to reset the password for {email|tom.bergstrom@foundation.com}. If it was you, set a new one now.',
      {
        note: 'The link works for {link_life|30 minutes} and only once. If it was not you, do nothing. Your password stays the same.',
      },
    ],
    button: 'Set a new password',
  },
  'AC-07': {
    name: 'Password changed',
    sentTo: 'Account holder',
    sentWhen: 'The password is changed',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Your password was changed',
    preview: 'Not you? Lock your account now.',
    heading: 'Your password was changed',
    blocks: [
      {
        facts: [
          ['When', '{changed_at|9 December 2026, 10:24}'],
          ['Where', '{device|MacBook Pro, Chrome, Lagos}'],
        ],
      },
      'If this was you, there is nothing to do. If it was not, lock your account and we help you get it back.',
    ],
    button: 'This was not me',
  },
  'AC-08': {
    name: 'Account locked',
    sentTo: 'Account holder',
    sentWhen: 'Too many wrong passwords or codes',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Your account is locked for 15 minutes',
    preview: 'Too many wrong tries.',
    heading: 'Your account is locked for 15 minutes',
    blocks: [
      'Someone entered a wrong password too many times. You can try again at {unlock_time|10:39}.',
      'If you forgot your password, set a new one. If it was not you, a new password is also the safest step.',
    ],
    button: 'Set a new password',
  },
  'AC-09': {
    name: 'New device',
    sentTo: 'Account holder',
    sentWhen: 'A login from a device not seen before',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'New login to your account',
    preview: 'Check that this was you.',
    heading: 'Was this you?',
    blocks: [
      'Your account was opened on a new device.',
      {
        facts: [
          ['Device', '{device|iPhone 14, Safari}'],
          ['Place', '{place|Lagos, Nigeria}'],
          ['When', '{login_at|8 December 2026, 19:12}'],
        ],
      },
      'If it was you, there is nothing to do.',
    ],
    button: 'This was not me',
  },
  'AC-10': {
    name: 'Login phone changed',
    sentTo: 'Account holder',
    sentWhen: 'The phone that gets login codes is changed',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Your login phone was changed',
    preview: 'Codes now go to a new number.',
    heading: 'Your login codes go to a new phone',
    blocks: [
      {
        facts: [
          ['New phone', 'Ending {phone_end|5097}'],
          ['Changed', '{changed_at|9 December 2026, 10:31}'],
        ],
      },
      'If you did not do this, tell us now. Someone else may be able to open your account.',
    ],
    button: 'This was not me',
  },
  'AC-11': {
    name: 'Login code by email',
    sentTo: 'Account holder who cannot get a text',
    sentWhen: 'A code is asked for by email',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: '{code|482 913} is your login code',
    preview: 'It works for 10 minutes.',
    heading: 'Your login code',
    blocks: [
      { code: '{code|482 913}' },
      'It works for 10 minutes. Nobody from Foundation HR or your company will ever ask you for it.',
    ],
  },
  'AC-12': {
    name: 'Your access changed',
    sentTo: 'Admin or manager',
    sentWhen: 'A role is added, changed or removed',
    group: 'AC',
    kind: 'always',
    look: 'std',
    subject: 'Your access to {company|Foundation} changed',
    preview: 'See what you can do now.',
    heading: 'Your access changed',
    blocks: [
      '{changed_by|Olusayo Jobi} changed what you can see and do in Foundation HR.',
      {
        facts: [
          ['Before', '{old_role|HR admin}'],
          ['Now', '{new_role|Performance admin}'],
          ['From', '{changed_at|9 December 2026}'],
        ],
      },
      'Is something missing that you need? Ask {changed_by|Olusayo Jobi}.',
    ],
    button: 'Open Foundation HR',
  },
  'BL-01': {
    name: 'Finish setting up',
    sentTo: 'Company owner',
    sentWhen: 'Setup is not finished after 3 days',
    group: 'BL',
    kind: 'choice',
    look: 'std',
    subject: '{steps_left|2} steps left to set up {company|Foundation}',
    preview: 'Pick up where you stopped.',
    heading: 'You are nearly set up',
    blocks: [
      'You finished {steps_done|2 of 4} steps. These are left:',
      { steps: ['Bring in your people', 'Choose who else can manage HR'] },
      'You can add people from a CSV file, so it does not have to be one by one.',
    ],
    button: 'Finish setting up',
  },
  'BL-02': {
    name: 'Import finished',
    sentTo: 'Admin who uploaded the file',
    sentWhen: 'A CSV upload of people is finished',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: '{imported|42} people were added',
    preview: '{failed|3} rows need a fix.',
    heading: 'Your upload is finished',
    blocks: [
      {
        facts: [
          ['File', '{file_name|employees.csv}'],
          ['Added', '{imported|42} people'],
          ['Not added', '{failed|3} rows'],
        ],
      },
      'The rows that were not added have a missing work email or start date. Fix them in the list and upload only those again.',
    ],
    button: 'See the {failed|3} rows',
  },
  'BL-03': {
    name: 'Export ready',
    sentTo: 'Admin who asked for the export',
    sentWhen: 'A report or data export is ready',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your export is ready',
    preview: 'Log in to download it.',
    heading: 'Your export is ready',
    blocks: [
      {
        facts: [
          ['Export', '{export_name|Employee list}'],
          ['Asked for', '{requested_at|9 December 2026, 11:02}'],
          ['Available until', '{expires_at|16 December 2026}'],
        ],
      },
      {
        note: 'It holds personal details, so it is not attached. You log in to download it, and the download is recorded.',
      },
    ],
    button: 'Go to my export',
  },
  'BL-04': {
    name: 'Payment receipt',
    sentTo: 'Billing contact',
    sentWhen: 'A subscription payment goes through',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Receipt for {period|December 2026}',
    preview: '{amount|₦45,000} paid. Thank you.',
    heading: 'Thank you, your payment went through',
    blocks: [
      {
        facts: [
          ['Plan', '{plan|Performance management}'],
          ['Period', '{period|December 2026}'],
          ['Amount', '{amount|₦45,000}'],
          ['Paid with', '{card|Visa ending 1234}'],
          ['Invoice', '{invoice_number|#007}'],
        ],
      },
    ],
    button: 'Download invoice',
  },
  'BL-05': {
    name: 'Payment failed',
    sentTo: 'Billing contact and owner',
    sentWhen: 'A payment is refused',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'We could not take your payment',
    preview: 'Your team can carry on until {grace_end_short|15 December}.',
    heading: 'Your payment did not go through',
    blocks: [
      'Your bank refused {amount|₦45,000} on {card|Visa ending 1234}. This often means that a card is out of date or has a limit.',
      {
        facts: [
          ['We try again on', '{retry_date|12 December 2026}'],
          ['Access stays on until', '{grace_end|15 December 2026}'],
        ],
      },
      'Nothing changes for your team today.',
    ],
    button: 'Update payment',
  },
  'BL-06': {
    name: 'Last notice before pause',
    sentTo: 'Billing contact and owner',
    sentWhen: '2 days before access is paused',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your account is paused on {grace_end_short|15 December}',
    preview: 'Update your payment to keep it open.',
    heading: 'Your account will be paused on {grace_end|15 December 2026}',
    blocks: [
      'We tried {tries|3} times to take {amount|₦45,000}. If it is not paid by {grace_end|15 December 2026}, people can still log in and download their own documents, but nobody can add or change anything.',
      { note: 'Nothing is deleted. Everything comes back as soon as you pay.' },
    ],
    button: 'Pay now',
  },
  'BL-07': {
    name: 'Card runs out soon',
    sentTo: 'Billing contact',
    sentWhen: '30 days before the card runs out',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your card runs out this month',
    preview: 'Add a new one before the next payment.',
    heading: 'Your card runs out soon',
    blocks: [
      {
        facts: [
          ['Card', '{card|Visa ending 1234}'],
          ['Runs out', '{card_end|December 2026}'],
          ['Next payment', '{next_payment|1 January 2027}'],
        ],
      },
      'Add a new card before the next payment, so nothing stops for your team.',
    ],
    button: 'Update card',
  },
  'BL-08': {
    name: 'Plan changed',
    sentTo: 'Billing contact and owner',
    sentWhen: 'A plan is added, changed or ended',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your plan changed',
    preview: 'What you have now, and what you pay.',
    heading: 'Your plan changed',
    blocks: [
      {
        facts: [
          ['Before', '{old_plan|Talent management}'],
          ['Now', '{new_plan|Talent and Performance management}'],
          ['Starts', '{start_date|1 January 2027}'],
          ['New price', '{new_price|₦46,000 a month}'],
        ],
      },
      '{changed_by|Olusayo Jobi} made this change.',
    ],
    button: 'See my plan',
  },
  'BL-09': {
    name: 'Nearly full',
    sentTo: 'Billing contact and owner',
    sentWhen: '90% of the places are used',
    group: 'BL',
    kind: 'choice',
    look: 'std',
    subject: '{used|18} of {limit|20} places are used',
    preview: 'Add places before the next person joins.',
    heading: 'You are running out of places',
    blocks: [
      '{company|Foundation} uses {used|18} of {limit|20} places, and {joiners|3} people join next month. When the places run out, you cannot invite anyone new.',
    ],
    button: 'Add places',
  },
  'BL-10': {
    name: 'Plan renews soon',
    sentTo: 'Billing contact and owner',
    sentWhen: '30 days before a yearly plan renews',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your plan renews on {renew_date|1 February 2027}',
    preview: 'No action needed to carry on.',
    heading: 'Your plan renews on {renew_date|1 February 2027}',
    blocks: [
      {
        facts: [
          ['Plan', '{plan|Performance management, yearly}'],
          ['Places', '{limit|20}'],
          ['Price', '{amount|₦540,000}'],
        ],
      },
      'To carry on, do nothing. To change or stop the plan, do it before that date.',
    ],
    button: 'See my plan',
  },
  'BL-11': {
    name: 'Subscription ended',
    sentTo: 'Company owner',
    sentWhen: 'The company stops its subscription',
    group: 'BL',
    kind: 'always',
    look: 'std',
    subject: 'Your Foundation HR subscription has ended',
    preview: 'Your records stay available until {data_until|31 March 2027}.',
    heading: 'Your subscription has ended',
    blocks: [
      '{company|Foundation} can no longer add or change anything. You can still log in and take your records with you.',
      {
        facts: [
          ['Records available until', '{data_until|31 March 2027}'],
          ['After that', 'Deleted for good'],
        ],
      },
      'Employers often have to keep staff records after people leave, so please download them first.',
    ],
    button: 'Download our records',
    link: 'Start again',
  },
  'MK-01': {
    name: 'Demo booked',
    sentTo: 'Person who asked for a demo',
    sentWhen: 'A demo is booked on the website',
    group: 'MK',
    kind: 'always',
    look: 'founders',
    subject: 'Your demo is booked for {demo_date_short|14 January}',
    preview: '30 minutes, about your company.',
    heading: 'See you on {demo_date_short|14 January}, {first_name|Adaeze}',
    blocks: [
      {
        facts: [
          [
            'When',
            '{demo_date|14 January 2027}, {demo_time|11:00 to 11:30} (Lagos)',
          ],
          ['Where', 'Video call'],
          ['With', '{host|the Foundation HR team}'],
        ],
      },
      'Reply with the one thing in HR that takes too much of your week. We start there.',
    ],
    button: 'Add to calendar',
    link: 'Choose another time',
  },
  'MK-02': {
    name: 'Demo tomorrow',
    sentTo: 'Person with a demo booked',
    sentWhen: 'One day before the demo',
    group: 'MK',
    kind: 'always',
    look: 'std',
    subject: 'Tomorrow at {demo_time_short|11:00}: your demo',
    preview: 'The link to join is inside.',
    heading: 'Your demo is tomorrow',
    blocks: [
      {
        facts: [
          [
            'When',
            '{demo_date|14 January 2027}, {demo_time|11:00 to 11:30} (Lagos)',
          ],
          ['Where', 'Video call'],
        ],
      },
      'Bring a colleague if you like. The link works for both of you.',
    ],
    button: 'Join the call',
    link: 'Choose another time',
  },
  'MK-03': {
    name: 'After the demo',
    sentTo: 'Person who had a demo',
    sentWhen: 'One day after the demo',
    group: 'MK',
    kind: 'marketing',
    look: 'std',
    subject: 'What we talked about, and what comes next',
    preview: 'Your notes from the demo.',
    heading: 'Thank you for your time',
    blocks: [
      'You told us that {main_problem|appraisals take too long and people do not trust the result}. This is what we would do first:',
      {
        steps: [
          '{next_step_1|Set up one department with its real goals}',
          '{next_step_2|Run one short review with that team}',
          '{next_step_3|Look at the result together after 30 days}',
        ],
      },
      'Any questions? Reply to this email and a person answers.',
    ],
    button: 'Start with one team',
  },
  'MK-04': {
    name: 'We missed you',
    sentTo: 'Person who did not join the demo',
    sentWhen: 'The demo time passes and nobody joins',
    group: 'MK',
    kind: 'marketing',
    look: 'std',
    subject: 'Shall we find another time?',
    preview: 'No problem, it happens.',
    heading: 'We missed you today',
    blocks: [
      'Work gets in the way, we know. Choose another time when it suits you. It still takes 30 minutes.',
    ],
    button: 'Choose another time',
  },
  'MK-05': {
    name: 'Message received',
    sentTo: 'Person who used a contact form',
    sentWhen: 'A contact or support form is sent',
    group: 'MK',
    kind: 'always',
    look: 'std',
    subject: 'We have your message',
    preview: 'We answer by {answer_by|the end of tomorrow}.',
    heading: 'We have your message',
    blocks: [
      'A person reads it and answers by {answer_by|the end of tomorrow}.',
      {
        quote: '{message|Can Foundation HR keep our two offices apart?}',
        by: 'You wrote',
      },
      'To add something, reply to this email.',
    ],
  },
  'MK-06': {
    name: 'Newsletter',
    sentTo: 'People who chose to get news',
    sentWhen: 'Once a month',
    group: 'MK',
    kind: 'marketing',
    look: 'standup',
    subject: '{subject_line|How to give feedback people can act on}',
    preview: 'One idea, one template, five minutes.',
    heading: '{headline|How to give feedback people can act on}',
    blocks: [
      '{intro|Most feedback fails because it describes a person instead of a moment. Say what happened, what it led to, and what you would like next time.}',
      {
        steps: [
          '{article_1|A 30-60-90 day plan that a new hire can follow}',
          '{article_2|What to keep in a file for every employee}',
          '{article_3|How to run a pay day that goes right}',
        ],
      },
    ],
    button: '{cta_label|Read the article}',
  },
  'MK-07': {
    name: 'New in Foundation HR',
    sentTo: 'Admins and owners who chose to get news',
    sentWhen: 'A feature is released',
    group: 'MK',
    kind: 'marketing',
    look: 'hr-lead',
    subject: 'New: {feature|360 feedback with your own questions}',
    preview:
      '{feature_line|Write the questions once, use them in every cycle.}',
    heading: '{feature|360 feedback with your own questions}',
    blocks: [
      '{feature_text|You can now write your own question sets and use them in any 360 cycle. Each set locks when the first answer comes in, so everyone answers the same questions.}',
    ],
    button: 'See how it works',
  },
  'MK-08': {
    name: 'Planned downtime',
    sentTo: 'Admins',
    sentWhen: 'A planned pause in the service',
    group: 'MK',
    kind: 'always',
    look: 'std',
    subject:
      'Foundation HR is closed on {date|Sunday 17 January}, {hours|01:00 to 03:00}',
    preview: 'Nothing is lost. Plan around it.',
    heading: 'A short pause on {date|Sunday 17 January}',
    blocks: [
      'We are updating Foundation HR. Nobody can log in during this time.',
      {
        facts: [
          ['Starts', '{start|17 January 2027, 01:00} (Lagos)'],
          ['Ends', '{end|03:00}'],
        ],
      },
      'Anything saved before then is safe. Deadlines on that day move to the next day.',
    ],
    button: 'See service status',
  },
  'MK-09': {
    name: 'Problem in the service',
    sentTo: 'Admins',
    sentWhen: 'A problem is found, and again when it is fixed',
    group: 'MK',
    kind: 'always',
    look: 'std',
    subject: '{status|Fixed}: {problem|people could not log in}',
    preview: '{status_line|Everything works again.}',
    heading: '{status|Fixed}: {problem|people could not log in}',
    blocks: [
      {
        facts: [
          ['Started', '{started_at|9 December 2026, 08:10}'],
          ['Ended', '{ended_at|08:52}'],
          ['Who noticed', '{affected|People who log in with Google}'],
        ],
      },
      '{what_happened|A change on our side stopped Google logins. We took it back. No data was lost or shown to anyone else.}',
    ],
    button: 'See service status',
  },
  'MK-10': {
    name: 'Terms or privacy change',
    sentTo: 'Every account owner',
    sentWhen: '30 days before new terms start',
    group: 'MK',
    kind: 'always',
    look: 'std',
    subject:
      'Our {document|privacy policy} changes on {start_date|1 February 2027}',
    preview: 'What changes, in plain words.',
    heading: 'Our {document|privacy policy} is changing',
    blocks: [
      'The new version starts on {start_date|1 February 2027}. What is different:',
      {
        steps: [
          '{change_1|We name every company that stores data for us}',
          '{change_2|You can ask for a copy of your data in one step}',
        ],
      },
      'You do not have to do anything. If you do not agree, you can close your account before that date.',
    ],
    button: 'Read the new version',
  },
  'JN-01': {
    name: 'Offer letter to sign',
    sentTo: 'New hire',
    sentWhen: 'HR sends the offer',
    group: 'JN',
    kind: 'always',
    look: 'hr-lead',
    subject: 'Your offer from {company|Foundation}',
    preview: 'Read it, then sign it online.',
    heading: '{company|Foundation} would like you to join',
    blocks: [
      'Hello {first_name|Olivia}, your offer letter is ready to read and sign.',
      {
        facts: [
          ['Job', '{job_title|Product designer}'],
          ['Start date', '{start_date|4 January 2027}'],
          ['Sign by', '{sign_by|18 December 2026}'],
        ],
      },
      { note: 'Your pay is in the letter, not in this email.' },
    ],
    button: 'Read my offer',
    link: 'Ask HR a question',
  },
  'JN-02': {
    name: 'Offer not signed yet',
    sentTo: 'New hire who has not signed',
    sentWhen: '2 days before the offer ends',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: 'Your offer is open until {sign_by_short|18 December}',
    preview: 'Questions first? Ask HR.',
    heading: 'Your offer is waiting for you',
    blocks: [
      'Your offer from {company|Foundation} is open until {sign_by|18 December 2026}. If something holds you back, {hr_name|Dolapo Sanni} in HR is happy to talk it through.',
    ],
    button: 'Read my offer',
    link: 'Ask HR a question',
  },
  'JN-03': {
    name: 'Offer signed',
    sentTo: 'HR and the line manager',
    sentWhen: 'The new hire signs, or says no',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: '{employee|Olivia Rhye} {decision|signed the offer}',
    preview: 'Next: the joining steps.',
    heading: '{employee|Olivia Rhye} {decision|signed the offer}',
    blocks: [
      {
        facts: [
          ['Job', '{job_title|Product designer}'],
          ['Starts', '{start_date|4 January 2027}'],
          ['Line manager', '{manager|Priscilla Jobi}'],
        ],
      },
      'The joining steps were sent to {employee|Olivia Rhye} at the same time.',
    ],
    button: 'See joining progress',
  },
  'JN-04': {
    name: 'Joining steps to finish',
    sentTo: 'New hire',
    sentWhen: 'Steps are open 14 and 7 days before the start',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: '{steps_left|3} steps left before {start_date|4 January}',
    preview: 'About 10 minutes.',
    heading: '{steps_left|3} steps left before you start',
    blocks: [
      'These are still open:',
      {
        steps: [
          'Add your documents',
          'Add people we can call',
          'Add your bank and tax details',
        ],
      },
      'You can stop at any point. Your answers are saved.',
    ],
    button: 'Carry on',
  },
  'JN-05': {
    name: 'One thing to fix',
    sentTo: 'New hire',
    sentWhen: 'HR sends an answer or document back',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: 'One thing to fix in your joining steps',
    preview: '{hr_name|Dolapo Sanni} left you a note.',
    heading: 'One thing to fix',
    blocks: [
      '{hr_name|Dolapo Sanni} checked your answers. All is fine except one:',
      { facts: [['Item', '{item|National identity card}']] },
      {
        quote:
          '{note|The photo is cut off on the right. Please take it again with all four corners in view.}',
        by: '{hr_name|Dolapo Sanni}, HR',
      },
    ],
    button: 'Fix it now',
  },
  'JN-06': {
    name: 'Everything is checked',
    sentTo: 'New hire',
    sentWhen: 'HR approves all joining steps',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: 'You are ready to start',
    preview: 'HR has checked everything.',
    heading: 'That is everything, {first_name|Olivia}',
    blocks: [
      '{hr_name|Dolapo Sanni} checked your answers and documents. There is nothing left to do before {start_date|4 January 2027}.',
      'You can already meet your team and look at your first courses.',
    ],
    button: 'Meet my team',
  },
  'JN-07': {
    name: 'Your first day',
    sentTo: 'New hire',
    sentWhen: '3 days before the start date',
    group: 'JN',
    kind: 'always',
    look: 'standup',
    subject: 'Your first day is {start_day|Monday 4 January}',
    preview: 'Where to go, when, and who meets you.',
    heading: 'See you on {start_day_short|Monday}, {first_name|Olivia}',
    blocks: [
      {
        facts: [
          ['Be there at', '{arrival_time|09:00}, front desk'],
          ['Address', '{address|Floor 1, 12 Marina, Lagos}'],
          ['Who meets you', '{manager|Priscilla Jobi}, your line manager'],
          ['Your laptop', '{laptop_place|Ready at IT on floor 2}'],
        ],
      },
      'Bring the original of your identity card. Everything else is done.',
    ],
    button: 'See my first day',
  },
  'JN-08': {
    name: 'Welcome on day one',
    sentTo: 'New employee',
    sentWhen: '08:00 on the start date',
    group: 'JN',
    kind: 'choice',
    look: 'big-team',
    subject: 'Welcome to {company|Foundation}, {first_name|Olivia}',
    preview: 'Three small things for today.',
    heading: 'Welcome to {company|Foundation}, {first_name|Olivia}',
    blocks: [
      '{welcome_message|We are glad you are here. Nobody expects you to know everything this week, so ask.}',
      {
        steps: [
          'Read and sign the handbook',
          'Say hello to your team',
          'Look at your first course',
        ],
      },
    ],
    button: 'Open my home page',
  },
  'JN-09': {
    name: 'New person in your team',
    sentTo: 'Line manager',
    sentWhen: '7 days before the start date',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: '{employee|Olivia Rhye} joins your team on {start_date|4 January}',
    preview: '{tasks_left|2} things to do before then.',
    heading: '{employee|Olivia Rhye} joins you on {start_date|4 January}',
    blocks: [
      {
        facts: [
          ['Job', '{job_title|Product designer}'],
          ['Arrives', '{arrival|Monday 09:00, front desk}'],
        ],
      },
      'Before then, please:',
      {
        steps: [
          'Plan a first talk on day one',
          'Choose a colleague who helps out in the first weeks',
        ],
      },
    ],
    button: 'Get ready for {employee_first|Olivia}',
  },
  'JN-10': {
    name: 'Joining task for you',
    sentTo: 'IT, facilities or anyone with a joining task',
    sentWhen: 'A joining task is given to someone',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: 'For {employee|Olivia Rhye}: {task_lower|prepare a laptop}',
    preview: 'Due {due_date_short|31 December}.',
    heading: '{task|Prepare a laptop} for {employee|Olivia Rhye}',
    blocks: [
      {
        facts: [
          ['Due', '{due_date|31 December 2026}'],
          ['Starts', '{start_date|4 January 2027}'],
          ['Job', '{job_title|Product designer}'],
          ['Asked by', '{asked_by|Dolapo Sanni}'],
        ],
      },
    ],
    button: 'Open task',
  },
  'JN-11': {
    name: 'Joining answers to check',
    sentTo: 'HR',
    sentWhen: 'A new hire sends the joining steps',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject: '{employee|Olivia Rhye} sent the joining steps',
    preview: 'Please check them by {check_by_short|23 December}.',
    heading: '{employee|Olivia Rhye} is ready to be checked',
    blocks: [
      {
        facts: [
          ['Starts', '{start_date|4 January 2027}'],
          ['Documents', '{documents|4} added'],
          ['Check by', '{check_by|23 December 2026}'],
        ],
      },
      '{employee|Olivia Rhye} was told to expect an answer by that date.',
    ],
    button: 'Check answers',
  },
  'JN-12': {
    name: 'Offer withdrawn',
    sentTo: 'New hire whose start is cancelled',
    sentWhen: 'HR cancels a hire before the start date, after a call',
    group: 'JN',
    kind: 'always',
    look: 'quiet',
    subject: 'About your offer from {company|Foundation}',
    preview: 'Please read the letter from HR.',
    heading: 'Your offer has been withdrawn',
    blocks: [
      'As {hr_name|Dolapo Sanni} told you on the phone, {company|Foundation} has withdrawn your offer for {job_title|the role of data analyst}. We are sorry. The letter gives the reason and the date.',
      'If you have questions, reply to this email. It goes to {hr_name|Dolapo Sanni}.',
    ],
    button: 'Read the letter',
  },
  'JN-13': {
    name: 'Probation ends soon',
    sentTo: 'Line manager',
    sentWhen: '30 days before probation ends',
    group: 'JN',
    kind: 'always',
    look: 'std',
    subject:
      '{employee|Daniel Jobi}: probation ends on {end_date_short|31 July}',
    preview: 'Confirm, extend or talk to HR.',
    heading:
      '{employee|Daniel Jobi}’s probation ends on {end_date|31 July 2026}',
    blocks: [
      'Please decide by {decide_by|24 July 2026}, so {employee|Daniel Jobi} hears it from you first and not from a letter.',
      {
        facts: [
          ['Started', '{start_date|1 May 2026}'],
          ['Ends', '{end_date|31 July 2026}'],
        ],
      },
    ],
    button: 'Make a decision',
  },
  'JN-14': {
    name: 'Probation passed',
    sentTo: 'Employee',
    sentWhen: 'Probation is confirmed and the letter is issued',
    group: 'JN',
    kind: 'always',
    look: 'founders',
    subject: 'You passed your probation',
    preview: 'Your confirmation letter is ready.',
    heading: 'Well done, {first_name|Daniel}',
    blocks: [
      'You passed your probation. You are a confirmed member of the team from {confirmed_from|1 August 2026}. Your letter is with your documents.',
    ],
    button: 'Read my letter',
  },
  'JN-15': {
    name: 'Probation extended',
    sentTo: 'Employee',
    sentWhen: 'Probation is extended, after a talk with the manager',
    group: 'JN',
    kind: 'always',
    look: 'quiet',
    subject: 'A letter about your probation',
    preview: 'Please read and answer it.',
    heading: 'Your probation has a new end date',
    blocks: [
      'As you discussed with {manager|Priscilla Jobi}, your probation is extended. The letter explains why, and what helps you pass.',
      {
        facts: [
          ['Old end date', '{old_end|31 July 2026}'],
          ['New end date', '{new_end|30 September 2026}'],
        ],
      },
    ],
    button: 'Read and answer',
    link: 'Ask HR a question',
  },
  'PD-01': {
    name: 'Bank account change started',
    sentTo: 'Employee, at work and personal email',
    sentWhen: 'A new bank account is entered',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject: 'Your bank account is being changed',
    preview: 'Not you? Stop it now.',
    heading: 'Someone asked to change your bank account',
    blocks: [
      {
        facts: [
          ['New account', '{bank|GTBank}, ending {account_end|1270}'],
          ['Asked on', '{changed_at|9 December 2026, 10:24}'],
          ['Used from', '{first_pay|December pay}'],
        ],
      },
      'If this was you, there is nothing to do. If it was not, stop the change now, before the next pay day.',
    ],
    button: 'This was not me',
  },
  'PD-02': {
    name: 'Bank account changed',
    sentTo: 'Employee, at work and personal email',
    sentWhen: 'Finance confirms the new account',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject: 'Your new bank account is in use',
    preview: 'From your {first_pay|December} pay.',
    heading: 'Your new bank account is in use',
    blocks: [
      {
        facts: [
          ['Account', '{bank|GTBank}, ending {account_end|1270}'],
          ['First pay', '{first_pay|December}'],
        ],
      },
    ],
    button: 'See my details',
    link: 'This was not me',
  },
  'PD-03': {
    name: 'Details changed',
    sentTo: 'Employee',
    sentWhen: 'HR approves or changes personal details',
    group: 'PD',
    kind: 'choice',
    look: 'std',
    subject: 'Your {field|home address} was updated',
    preview: 'See what changed.',
    heading: 'Your {field|home address} was updated',
    blocks: [
      '{changed_by|Dolapo Sanni} in HR confirmed the change. It is used from {start_date|11 December 2026}.',
    ],
    button: 'See my details',
  },
  'PD-04': {
    name: 'Document to sign',
    sentTo: 'Employee',
    sentWhen: 'HR sends a document to sign',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject: 'Please sign: {document|Employee handbook 2027}',
    preview: 'By {sign_by_short|31 December}.',
    heading: 'A document for you to read and sign',
    blocks: [
      {
        facts: [
          ['Document', '{document|Employee handbook 2027}'],
          ['Sign by', '{sign_by|31 December 2026}'],
          ['Reading time', '{reading_time|About 15 minutes}'],
        ],
      },
    ],
    button: 'Read and sign',
  },
  'PD-05': {
    name: 'Document still to sign',
    sentTo: 'Employee who has not signed',
    sentWhen: '7 days and 1 day before the date',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject: '{days_left|7} days left to sign {document_short|the handbook}',
    preview: 'By {sign_by_short|31 December}.',
    heading: '{document|Employee handbook 2027} is not signed yet',
    blocks: [
      'Please read and sign it by {sign_by|31 December 2026}. If you do not agree with something in it, ask HR before you sign.',
    ],
    button: 'Read and sign',
    link: 'Ask HR a question',
  },
  'PD-06': {
    name: 'Your document runs out',
    sentTo: 'Employee',
    sentWhen: '90, 30 and 7 days before a document runs out',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject:
      'Your {document_lower|work permit} runs out on {end_date|31 July 2027}',
    preview: 'Add the new one in time.',
    heading: 'Your {document_lower|work permit} runs out soon',
    blocks: [
      {
        facts: [
          ['Document', '{document|Work permit}'],
          ['Runs out', '{end_date|31 July 2027}'],
        ],
      },
      'Add the new one as soon as you have it. If it takes longer, tell HR now, so there is time to help.',
    ],
    button: 'Add new document',
    link: 'Tell HR it takes longer',
  },
  'PD-07': {
    name: 'Documents that need attention',
    sentTo: 'HR',
    sentWhen: 'First working day of the month, if there are any',
    group: 'PD',
    kind: 'choice',
    look: 'std',
    subject: '{total|6} documents need attention',
    preview: '{expiring|4} run out, {missing|2} are missing.',
    heading: '{total|6} documents need attention',
    blocks: [
      {
        facts: [
          ['Run out in 90 days', '{expiring|4}'],
          ['Missing', '{missing|2}'],
          ['First date', '{first_date|15 January 2027}'],
        ],
      },
      'The employees were told as well. You only need to follow up where the date is close.',
    ],
    button: 'See the list',
  },
  'PD-08': {
    name: 'Contract change to accept',
    sentTo: 'Employee',
    sentWhen: 'A contract is changed, made longer or renewed',
    group: 'PD',
    kind: 'always',
    look: 'std',
    subject: 'A change to your contract to read',
    preview: 'Read it and give your answer.',
    heading: 'Your contract is changing',
    blocks: [
      '{company|Foundation} suggests a change to your contract. Nothing changes until you accept it.',
      {
        facts: [
          ['What', '{change_type|New end date}'],
          ['From', '{effective_date|1 January 2027}'],
          ['Answer by', '{answer_by|18 December 2026}'],
        ],
      },
      {
        note: 'Pay is never shown in an email. If your pay changes, you see it after you log in.',
      },
    ],
    button: 'Read the change',
    link: 'Ask HR a question',
  },
  'PD-09': {
    name: 'Your new role',
    sentTo: 'Employee',
    sentWhen: 'A promotion or move is final',
    group: 'PD',
    kind: 'always',
    look: 'founders',
    subject: 'Your new role starts on {start_date_short|1 September}',
    preview: 'Your letter is ready.',
    heading: 'Congratulations, {first_name|Babalola}',
    blocks: [
      'Your move is final. This is what changes:',
      {
        facts: [
          ['New job', '{new_job|Senior product designer}'],
          ['Department', '{department|Design}'],
          ['Line manager', '{manager|Priscilla Jobi}'],
          ['From', '{start_date|1 September 2026}'],
        ],
      },
    ],
    button: 'Read my letter',
  },
  'LV-01': {
    name: 'Leave to approve',
    sentTo: 'Line manager',
    sentWhen: 'An employee asks for leave',
    group: 'LV',
    kind: 'always',
    look: 'std',
    subject:
      '{employee|Tom Bergstrom} asks for leave, {dates_short|21 to 24 December}',
    preview: '{working_days_short|4} working days. {cover|Bola Adisa} covers.',
    heading: '{employee|Tom Bergstrom} asks for leave',
    blocks: [
      {
        facts: [
          ['Dates', '{dates|21 to 24 December 2026}'],
          ['Type', '{leave_type|Annual leave}, {working_days|4 working days}'],
          ['Cover', '{cover|Bola Adisa}, {cover_status|has agreed}'],
          ['Also away', '{others_away|Nobody in your team}'],
        ],
      },
      {
        quote: '{note|Christmas with my parents}',
        by: '{employee|Tom Bergstrom}',
      },
    ],
    button: 'Answer this request',
  },
  'LV-02': {
    name: 'Leave approved',
    sentTo: 'Employee',
    sentWhen: 'The manager approves',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject: 'Your leave is approved: {dates_short|21 to 24 December}',
    preview: 'You are back on {back_on_short|28 December}.',
    heading: 'Enjoy your time off, {first_name|Tom}',
    blocks: [
      {
        facts: [
          ['Dates', '{dates|21 to 24 December 2026}'],
          ['Back at work', '{back_on|28 December 2026}'],
          ['Cover', '{cover|Bola Adisa}'],
          ['Days left this year', '{days_left|7}'],
        ],
      },
      {
        quote:
          '{manager_note|Enjoy it. Please leave Bola the release checklist.}',
        by: '{manager|Sarah Johnson}',
      },
    ],
    button: 'Write handover notes',
    link: 'Add to calendar',
  },
  'LV-03': {
    name: 'Leave declined',
    sentTo: 'Employee',
    sentWhen: 'The manager says no, always with a reason',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject: 'About your leave on {dates_short|14 September}',
    preview: '{manager|Sarah Johnson} could not approve it.',
    heading: 'Your leave was not approved',
    blocks: [
      {
        facts: [
          ['Dates', '{dates|14 September 2026}'],
          ['Type', '{leave_type|Casual leave}, {working_days|1 day}'],
        ],
      },
      {
        quote:
          '{reason|We release the billing upgrade that day and nobody can cover for you. The 15th or 16th would work.}',
        by: '{manager|Sarah Johnson}',
      },
      'No days were taken from your balance.',
    ],
    button: 'Ask for other dates',
  },
  'LV-04': {
    name: 'Asked to cover',
    sentTo: 'Colleague named as cover',
    sentWhen: 'Someone is named as cover',
    group: 'LV',
    kind: 'always',
    look: 'std',
    subject:
      'Can you cover for {employee_short|Tom} on {dates_short|21 to 24 December}?',
    preview: 'Say yes or no.',
    heading: 'Can you cover for {employee|Tom Bergstrom}?',
    blocks: [
      {
        facts: [
          ['Dates', '{dates|21 to 24 December 2026}'],
          [
            'What it means',
            '{cover_note|Handover notes come before the first day}',
          ],
        ],
      },
      'If it does not suit you, say no. {employee|Tom Bergstrom} can ask someone else.',
    ],
    button: 'Give my answer',
  },
  'LV-05': {
    name: 'Leave changed or cancelled',
    sentTo: 'Line manager and cover',
    sentWhen: 'Approved or pending leave is changed or cancelled',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject:
      '{employee|Tom Bergstrom} {action|cancelled} leave, {dates|21 to 24 December}',
    preview: '{next|Nothing for you to do.}',
    heading: '{employee|Tom Bergstrom} {action|cancelled} leave',
    blocks: [
      {
        facts: [
          ['Was', '{old_dates|21 to 24 December 2026}'],
          ['Now', '{new_dates|Working as normal}'],
        ],
      },
      '{next|Nothing for you to do.} The team calendar is up to date.',
    ],
    button: 'See team calendar',
  },
  'LV-06': {
    name: 'Someone is off sick',
    sentTo: 'Line manager',
    sentWhen: 'Sick leave is reported',
    group: 'LV',
    kind: 'always',
    look: 'std',
    subject: '{employee|Tom Bergstrom} is away today',
    preview: 'Expected back {back_on_short|Friday}.',
    heading: '{employee|Tom Bergstrom} is away today',
    blocks: [
      {
        facts: [
          ['Away', '{dates|9 to 10 December 2026}'],
          ['Expected back', '{back_on|11 December 2026}'],
        ],
      },
      { note: 'The reason is private. Only HR sees a doctor’s note.' },
    ],
    button: 'See team calendar',
  },
  'LV-07': {
    name: 'Leave starts tomorrow',
    sentTo: 'Employee',
    sentWhen: 'One working day before leave starts',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject: 'Before you go: hand over to {cover_short|Bola}',
    preview: 'Your leave starts tomorrow.',
    heading: 'Your leave starts tomorrow',
    blocks: [
      '{cover|Bola Adisa} covers for you from {start_date|21 December}. You have not written handover notes yet. Three lines are enough: what is running, what can wait, and who to ask.',
    ],
    button: 'Write handover notes',
  },
  'LV-08': {
    name: 'Days that will be lost',
    sentTo: 'Employee with days left',
    sentWhen: '60 and 30 days before days expire',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject: 'Use {days|2} leave days before {expiry_short|31 December}',
    preview: 'Up to {carry|5} days move to next year.',
    heading: 'You have {days|2} days to use before {expiry_short|31 December}',
    blocks: [
      'You have {left|7} days left. Up to {carry|5} move to next year and must be taken by {carry_expiry|31 March 2027}. The other {days|2} are lost if you do not take them by {expiry|31 December 2026}.',
    ],
    button: 'Ask for leave',
  },
  'LV-09': {
    name: 'Missing clock-out',
    sentTo: 'Employee',
    sentWhen: 'A day has no clock-out by the next morning',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject: 'You did not clock out on {day|Friday}',
    preview: 'Fix it before {fix_by_short|15 December}.',
    heading: 'When did you finish on {day|Friday}?',
    blocks: [
      {
        facts: [
          ['Day', '{date|4 December 2026}'],
          ['Clocked in', '{clock_in|08:56}'],
          ['Clocked out', 'Missing'],
        ],
      },
      'Add the time before {fix_by|15 December 2026}, so your hours are right.',
    ],
    button: 'Add the time',
  },
  'LV-10': {
    name: 'Public holiday',
    sentTo: 'Everyone at the location',
    sentWhen: '5 days before a public holiday',
    group: 'LV',
    kind: 'choice',
    look: 'std',
    subject:
      '{holiday|Christmas Day}: we are closed on {date_short|25 December}',
    preview: 'A day off, not taken from your leave.',
    heading: 'We are closed for {holiday|Christmas Day}',
    blocks: [
      {
        facts: [
          ['Closed', '{date|Friday 25 December 2026}'],
          ['Open again', '{open_on|Monday 28 December 2026}'],
        ],
      },
      'It does not use up your leave. If you work that day, your manager agrees the time with you.',
    ],
    button: 'See public holidays',
  },
  'PY-01': {
    name: 'Payslip ready',
    sentTo: 'Employee',
    sentWhen: 'Payslips are published',
    group: 'PY',
    kind: 'choice',
    look: 'std',
    subject: 'Your {month|November} payslip is ready',
    preview: 'Log in to see it.',
    heading: 'Your {month|November} payslip is ready',
    blocks: [
      'You can see what you earned, what was taken off, and how it compares with last month.',
      {
        note: 'We never put your pay in an email or attach your payslip. An email that does is not from us.',
      },
    ],
    button: 'See my payslip',
  },
  'PY-02': {
    name: 'Payslip corrected',
    sentTo: 'Employee',
    sentWhen: 'A published payslip is replaced',
    group: 'PY',
    kind: 'always',
    look: 'std',
    subject: 'Your {month_short|October} payslip was corrected',
    preview: 'Please use the new one.',
    heading: 'Your {month_short|October} payslip was corrected',
    blocks: [
      'Finance found a mistake in your {month|October 2026} payslip and replaced it. The new one shows what changed and why. The old one is kept and marked as replaced.',
    ],
    button: 'See what changed',
    link: 'Ask about my pay',
  },
  'PY-03': {
    name: 'Pay question answered',
    sentTo: 'Employee',
    sentWhen: 'Payroll answers a pay question',
    group: 'PY',
    kind: 'choice',
    look: 'std',
    subject: 'Payroll answered your question',
    preview: 'About your {month_short|November} payslip.',
    heading: 'Payroll answered your question',
    blocks: [
      'Your question about your {month|November 2026} payslip has an answer. It is about your pay, so you read it after you log in.',
    ],
    button: 'Read the answer',
  },
  'PY-04': {
    name: 'Year summary ready',
    sentTo: 'Employee',
    sentWhen: 'The yearly pay summary is published',
    group: 'PY',
    kind: 'choice',
    look: 'std',
    subject: 'Your {year|2026} pay summary is ready',
    preview: 'Everything you earned and paid in one place.',
    heading: 'Your {year|2026} pay summary is ready',
    blocks: [
      'It shows your pay, tax, pension and housing fund for the whole year. Banks and tax offices often ask for it, so keep a copy.',
    ],
    button: 'See my summary',
  },
  'RQ-01': {
    name: 'Needs your approval',
    sentTo: 'Next approver',
    sentWhen: 'A request reaches someone’s turn',
    group: 'RQ',
    kind: 'always',
    look: 'std',
    subject:
      '{employee|Tom Bergstrom}: {request_lower|money back, client taxi}',
    preview: 'Please answer by {due_date_short|10 December}.',
    heading: 'A request needs your answer',
    blocks: [
      {
        facts: [
          ['From', '{employee|Tom Bergstrom}'],
          ['What', '{request|Money back, client taxi}'],
          ['Request', '{request_id|RQ-009}'],
          ['Answer by', '{due_date|10 December 2026}'],
          ['After you', '{next_approver|Finance}'],
        ],
      },
    ],
    button: 'Open request',
  },
  'RQ-02': {
    name: 'Request still waiting',
    sentTo: 'Approver who has not answered',
    sentWhen: '1 and 2 working days after it arrived',
    group: 'RQ',
    kind: 'always',
    look: 'std',
    subject:
      'Still waiting: {request_short|money back} for {employee|Tom Bergstrom}',
    preview: '{days_left|1} day left to answer.',
    heading: '{employee|Tom Bergstrom} is waiting for you',
    blocks: [
      {
        facts: [
          ['What', '{request|Money back, client taxi}'],
          ['Waiting since', '{since|7 December 2026}'],
          ['Answer by', '{due_date|10 December 2026}'],
        ],
      },
      'After that date, the request goes to {escalates_to|David Lee} instead, and this is noted on it.',
    ],
    button: 'Open request',
  },
  'RQ-03': {
    name: 'Request passed to you',
    sentTo: 'Next approver in line',
    sentWhen: 'An approver did not answer in time',
    group: 'RQ',
    kind: 'always',
    look: 'std',
    subject:
      'Passed to you: {request_short|money back} for {employee|Tom Bergstrom}',
    preview: '{skipped|Sarah Johnson} did not answer in time.',
    heading: 'This request was passed to you',
    blocks: [
      '{skipped|Sarah Johnson} did not answer within {limit|3 working days}, so it is now yours.',
      {
        facts: [
          ['From', '{employee|Tom Bergstrom}'],
          ['What', '{request|Money back, client taxi}'],
          ['Answer by', '{due_date|15 December 2026}'],
        ],
      },
    ],
    button: 'Open request',
  },
  'RQ-04': {
    name: 'A question about your request',
    sentTo: 'Person who asked',
    sentWhen: 'An approver asks a question',
    group: 'RQ',
    kind: 'choice',
    look: 'std',
    subject: '{approver_short|Sarah} needs an answer',
    preview: 'About {request_short|your money back request}.',
    heading: '{approver|Sarah Johnson} has a question',
    blocks: [
      { facts: [['Request', '{request|Money back, client taxi}']] },
      {
        quote:
          '{question|I cannot read the amount. Can you add a clearer picture?}',
        by: '{approver|Sarah Johnson}',
      },
      'Your request waits until you answer.',
    ],
    button: 'Answer {approver_first|Sarah}',
  },
  'RQ-05': {
    name: 'Request moved on',
    sentTo: 'Person who asked',
    sentWhen: 'One approver says yes and others follow',
    group: 'RQ',
    kind: 'choice',
    look: 'std',
    subject:
      '{approver_short|Sarah} said yes to {request_short|your money back request}',
    preview: 'Next: {next_approver|Finance}.',
    heading: 'One step closer',
    blocks: [
      {
        facts: [
          ['Request', '{request|Money back, client taxi}'],
          ['Said yes', '{approver|Sarah Johnson}'],
          ['Next', '{next_approver|Finance}, up to 3 working days'],
        ],
      },
    ],
    button: 'See my request',
  },
  'RQ-06': {
    name: 'Request approved',
    sentTo: 'Person who asked',
    sentWhen: 'The last approver says yes',
    group: 'RQ',
    kind: 'choice',
    look: 'std',
    subject: 'Approved: {request_lower|money back, client taxi}',
    preview: '{what_next|Paid with your next pay.}',
    heading: 'Your request is approved',
    blocks: [
      {
        facts: [
          ['Request', '{request|Money back, client taxi}'],
          ['Approved by', '{approver|Sarah Johnson and Finance}'],
          ['What happens now', '{what_next_short|Paid with your next pay}'],
        ],
      },
    ],
    button: 'See my request',
  },
  'RQ-07': {
    name: 'Request declined',
    sentTo: 'Person who asked',
    sentWhen: 'An approver says no, always with a reason',
    group: 'RQ',
    kind: 'choice',
    look: 'std',
    subject: 'About {request|your money back request}',
    preview: '{approver|Sarah Johnson} could not approve it.',
    heading: 'Your request was not approved',
    blocks: [
      { facts: [['Request', '{request_short|Money back, desk chair}']] },
      {
        quote: '{reason|The company pays up to ₦80,000 for home furniture.}',
        by: '{approver|Sarah Johnson}',
      },
      '{retry_text|You can ask again for that amount.}',
    ],
    button: 'Ask again',
    link: 'Ask why',
  },
  'RQ-08': {
    name: 'Letter ready',
    sentTo: 'Person who asked for a letter',
    sentWhen: 'HR issues the letter',
    group: 'RQ',
    kind: 'always',
    look: 'std',
    subject: 'Your {letter_lower|proof of employment} is ready',
    preview: 'Log in to download it.',
    heading: 'Your {letter_lower|proof of employment} is ready',
    blocks: [
      {
        facts: [
          ['Letter', '{letter|Proof of employment}'],
          ['Addressed to', '{addressed_to|GTBank}'],
          ['Signed by', '{signed_by|Dolapo Sanni}'],
        ],
      },
    ],
    button: 'Download letter',
  },
  'RQ-09': {
    name: 'You act for a colleague',
    sentTo: 'Person who takes over approvals',
    sentWhen: 'Approvals are handed over',
    group: 'RQ',
    kind: 'always',
    look: 'std',
    subject:
      'You answer requests for {approver|Adeola Bakare} until {end_date_short|12 August}',
    preview: '{waiting|3} are waiting now.',
    heading: 'You answer for {approver|Adeola Bakare}',
    blocks: [
      {
        facts: [
          ['From', '{start_date|29 July 2026}'],
          ['Until', '{end_date|12 August 2026}'],
          ['Waiting now', '{waiting|3} requests'],
        ],
      },
      'Each answer shows that you gave it for {approver|Adeola Bakare}.',
    ],
    button: 'See the requests',
  },
  'RQ-10': {
    name: 'Query to answer',
    sentTo: 'Employee who gets a query',
    sentWhen: 'HR sends a formal query',
    group: 'RQ',
    kind: 'always',
    look: 'quiet',
    subject: 'A letter from HR that needs your answer',
    preview: 'Please answer by {due_date_short|25 July}.',
    heading: 'HR has sent you a letter',
    blocks: [
      'The letter asks for your side of something that happened at work. Please read it and answer in your own words by {due_date|25 July 2026}.',
      'No decision has been made. You can add files, and you can ask HR for more time.',
    ],
    button: 'Read and answer',
    link: 'Ask for more time',
  },
  'RQ-11': {
    name: 'Query answered',
    sentTo: 'HR and the head of department',
    sentWhen: 'The employee answers a query',
    group: 'RQ',
    kind: 'always',
    look: 'quiet',
    subject: 'An answer to query {request_id|RQ-014}',
    preview: 'Log in to read it.',
    heading: 'A query has been answered',
    blocks: [
      'The answer to query {request_id|RQ-014} is in. It is confidential, so it is not shown here.',
    ],
    button: 'Read the answer',
  },
  'GL-01': {
    name: 'Set your goals',
    sentTo: 'Everyone in the cycle',
    sentWhen: 'Goal setting opens',
    group: 'GL',
    kind: 'choice',
    look: 'std',
    subject: 'Time to set your goals for {cycle|2027}',
    preview:
      'Send them to {manager_short|Sarah} by {due_date_short|31 October}.',
    heading: 'Set your goals for {cycle|2027}',
    blocks: [
      'Write down what you want to get done and how you will know it worked. Link each goal to one of your department’s goals.',
      {
        facts: [
          ['Send to', '{manager|Sarah Johnson}'],
          ['By', '{due_date|31 October 2026}'],
          ['Weights', 'Together 100%'],
        ],
      },
    ],
    button: 'Set my goals',
  },
  'GL-02': {
    name: 'Goals to approve',
    sentTo: 'Line manager',
    sentWhen: 'An employee sends goals',
    group: 'GL',
    kind: 'always',
    look: 'std',
    subject: '{employee|Tom Bergstrom} sent {goal_count|6} goals',
    preview: 'Approve them or send them back.',
    heading: '{employee|Tom Bergstrom} sent goals to you',
    blocks: [
      {
        facts: [
          ['Goals', '{goal_count|6}'],
          ['Weights', '{weight_total|100%}'],
          ['Answer by', '{due_date|14 October 2026}'],
        ],
      },
    ],
    button: 'Look at the goals',
  },
  'GL-03': {
    name: 'Goals approved',
    sentTo: 'Employee',
    sentWhen: 'The manager approves the goals',
    group: 'GL',
    kind: 'choice',
    look: 'std',
    subject: 'Your goals are approved',
    preview: 'You can start.',
    heading: 'Your goals are approved',
    blocks: [
      '{manager|Sarah Johnson} approved your {goal_count|6} goals. Add a short update whenever something changes. It makes your review much easier later.',
    ],
    button: 'See my goals',
  },
  'GL-04': {
    name: 'Goal sent back',
    sentTo: 'Employee',
    sentWhen: 'The manager sends a goal back',
    group: 'GL',
    kind: 'choice',
    look: 'std',
    subject: '{manager_short|Sarah} sent a goal back to you',
    preview: 'One change needed.',
    heading: 'One goal needs a change',
    blocks: [
      { facts: [['Goal', '{goal|Improve uptime of core services}']] },
      {
        quote:
          '{note|Good goal. Please add how we measure it, so we both know when it is done.}',
        by: '{manager|Sarah Johnson}',
      },
    ],
    button: 'Change this goal',
  },
  'GL-05': {
    name: 'Update your progress',
    sentTo: 'Goal owner',
    sentWhen: 'An update is due',
    group: 'GL',
    kind: 'choice',
    look: 'std',
    subject: 'How are your goals going?',
    preview: 'A line or two is enough.',
    heading: 'How are your goals going?',
    blocks: [
      'Your last update was on {last_update|14 October 2026}. Two minutes now means that nobody has to rely on memory at the end of the year.',
      { facts: [['Goals without an update', '{goal_count|3}']] },
    ],
    button: 'Add an update',
  },
  'GL-06': {
    name: 'A linked goal changed',
    sentTo: 'People with goals linked to it',
    sentWhen: 'A company or department goal changes',
    group: 'GL',
    kind: 'choice',
    look: 'std',
    subject: 'A goal above yours has changed',
    preview: 'Check that yours still fits.',
    heading: 'A goal above yours has changed',
    blocks: [
      {
        facts: [
          ['Goal', '{goal|Improve operational efficiency}'],
          [
            'What changed',
            '{change|The end date, from 30 November to 31 December}',
          ],
          ['Changed by', '{changed_by|Daniel Okon}'],
        ],
      },
      'Your own goal stays as it is. If it no longer fits, talk to {manager|Sarah Johnson}.',
    ],
    button: 'See the goal',
  },
  'AP-01': {
    name: 'Cycle opened',
    sentTo: 'Everyone in the cycle',
    sentWhen: 'An appraisal cycle is published',
    group: 'AP',
    kind: 'choice',
    look: 'std',
    subject: '{cycle|2026 Annual Appraisal} has started',
    preview: 'The dates that matter to you.',
    heading: '{cycle|2026 Annual Appraisal} has started',
    blocks: [
      'These are your dates:',
      {
        facts: [
          ['You rate yourself', '{self_dates|1 to 12 December 2026}'],
          ['Your manager reviews', '{manager_dates|13 December to 20 January}'],
          ['You get your result', '{result_date|20 March 2027}'],
        ],
      },
    ],
    button: 'See how it works',
  },
  'AP-02': {
    name: 'Self-assessment open',
    sentTo: 'Employee',
    sentWhen: 'The self-assessment stage opens',
    group: 'AP',
    kind: 'choice',
    look: 'std',
    subject: 'Your self-assessment is open',
    preview: 'Until {due_date_short|12 December}.',
    heading: 'Tell us about your year',
    blocks: [
      'Go through your goals, say how each one went, and add proof where you have it. Your updates from the year are already there.',
      {
        facts: [
          ['Send by', '{due_date|12 December 2026}'],
          ['Takes about', '{duration|45 minutes}'],
        ],
      },
      'You can stop and carry on later.',
    ],
    button: 'Start my self-assessment',
  },
  'AP-03': {
    name: 'Self-assessment closes soon',
    sentTo: 'Employee who has not sent it',
    sentWhen: '3 days before, and on the day',
    group: 'AP',
    kind: 'choice',
    look: 'std',
    subject: '{days_left|3} days left for your self-assessment',
    preview: '{answers_left|8} answers to go.',
    heading: '{days_left|3} days left',
    blocks: [
      'Your self-assessment closes on {due_date|12 December 2026}. You have {answers_left|8} answers left.',
      'If you cannot make it, ask for more time before it closes.',
    ],
    button: 'Carry on',
    link: 'Ask for more time',
  },
  'AP-04': {
    name: 'More time, yes or no',
    sentTo: 'Employee who asked for time',
    sentWhen: 'HR answers the question for more time',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'Your new date is {new_date_short|19 December}',
    preview: 'For your self-assessment.',
    heading: 'You have until {new_date|19 December 2026}',
    blocks: [
      '{hr_name|Dolapo Sanni} gave you more time for your self-assessment. {manager|Sarah Johnson} was told, so nothing else changes for you.',
    ],
    button: 'Carry on',
  },
  'AP-05': {
    name: 'Self-assessment sent to you',
    sentTo: 'Line manager',
    sentWhen: 'An employee sends the self-assessment',
    group: 'AP',
    kind: 'choice',
    look: 'std',
    subject: '{employee|Tom Bergstrom} sent a self-assessment',
    preview: 'Your review is due by {due_date_short|20 January}.',
    heading: '{employee|Tom Bergstrom} is ready for your review',
    blocks: [
      {
        facts: [
          ['Sent', '{sent_at|11 December 2026}'],
          ['Your review by', '{due_date|20 January 2027}'],
          ['Reviews left', '{reviews_left|12 of 18}'],
        ],
      },
    ],
    button: 'Start the review',
  },
  'AP-06': {
    name: 'Reviews still open',
    sentTo: 'Line manager with late reviews',
    sentWhen: '3 days before, on the day, or sent by the admin',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject:
      '{reviews_left|3} reviews to finish by {due_date_short|20 January}',
    preview: 'Your people are waiting for them.',
    heading: '{reviews_left|3} reviews to finish',
    blocks: [
      '{admin_note|Reviews close on 20 January. Please submit yours before then.}',
      {
        facts: [
          ['Due', '{due_date|20 January 2027}'],
          ['Not opened yet', '{not_opened|1}'],
          ['Started', '{started|2}'],
        ],
      },
    ],
    button: 'Finish my reviews',
  },
  'AP-07': {
    name: 'Second review for you',
    sentTo: 'Second reviewer',
    sentWhen: 'A manager submits a review',
    group: 'AP',
    kind: 'choice',
    look: 'std',
    subject: '{employee|Tom Bergstrom}: your second review',
    preview: 'Agree, or send it back.',
    heading: 'A review needs a second look',
    blocks: [
      {
        facts: [
          ['Employee', '{employee|Tom Bergstrom}'],
          ['Reviewed by', '{manager|Sarah Johnson}'],
          ['Answer by', '{due_date|20 January 2027}'],
        ],
      },
      'You agree or send it back with a note. You do not change the scores.',
    ],
    button: 'Open the review',
  },
  'AP-08': {
    name: 'Review sent back',
    sentTo: 'Line manager',
    sentWhen: 'The second reviewer sends a review back',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'A review came back to you',
    preview: '{second_reviewer|David Lee} left a note.',
    heading: '{second_reviewer|David Lee} sent a review back',
    blocks: [
      'It is the review of {employee|Tom Bergstrom}. The note is with the review, because it can be about ratings.',
      { facts: [['Send again by', '{due_date|20 January 2027}']] },
    ],
    button: 'Read the note',
  },
  'AP-09': {
    name: 'Calibration session planned',
    sentTo: 'Panel members',
    sentWhen: 'A session is planned or moved',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject:
      'Calibration: {session|Design & Product}, {session_date_short|28 January}',
    preview: '{people|48} people to discuss.',
    heading: 'You are on the {session|Design & Product} panel',
    blocks: [
      {
        facts: [
          [
            'When',
            '{session_date|28 January 2027}, {session_time|10:00 to 12:00}',
          ],
          ['People to discuss', '{people|48}'],
          ['Led by', '{facilitator|Dolapo Sanni}'],
        ],
      },
      {
        note: 'Names and ratings stay in Foundation HR. Please do not forward or print them.',
      },
    ],
    button: 'Prepare for the session',
    link: 'Add to calendar',
  },
  'AP-10': {
    name: 'Session to sign',
    sentTo: 'Review committee members',
    sentWhen: 'A session is ready for the last sign-off',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: '{session|Finance & Security} is ready for you to sign',
    preview: 'By {due_date_short|28 February}.',
    heading: 'One session is ready for you to sign',
    blocks: [
      {
        facts: [
          ['Session', '{session|Finance & Security}'],
          ['Signed so far', '{signed|2 of 4}'],
          ['Sign by', '{due_date|28 February 2027}'],
        ],
      },
      'Results go out only when every session is signed.',
    ],
    button: 'Read and sign',
  },
  'AP-11': {
    name: 'Results open to managers',
    sentTo: 'Line managers',
    sentWhen: '5 days before employees get their results',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'Your team’s results are ready for you',
    preview: 'Your team sees them on {result_date_short|20 March}.',
    heading: 'You see the results first',
    blocks: [
      'You have until {result_date|20 March 2027} to read them and plan a talk with each person. Please do not share them before that date.',
      {
        facts: [
          ['People in your team', '{team_size|18}'],
          ['Ratings changed in calibration', '{changed|2}'],
        ],
      },
    ],
    button: 'See the results',
  },
  'AP-12': {
    name: 'Your result is ready',
    sentTo: 'Employee',
    sentWhen: 'Results are published',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'Your appraisal result is ready',
    preview: '{cycle|2026 Annual Appraisal}',
    heading: 'Your result is ready, {first_name|Tom}',
    blocks: [
      'You can read your rating, how it was worked out, and what {manager|Sarah Johnson} wrote.',
      {
        facts: [
          ['Talk with {manager_first|Sarah}', '{talk_date|22 March 2027}'],
          ['Answer by', '{answer_by|3 April 2027}'],
        ],
      },
      'If you see it differently, you can say so or appeal after you have read it.',
    ],
    button: 'See my result',
  },
  'AP-13': {
    name: 'Your result has a note',
    sentTo: 'Employee whose rating changed in calibration',
    sentWhen: 'Results are published, instead of AP-12',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'Your appraisal result is ready',
    preview: 'Please read the note with it.',
    heading: 'Your result is ready, {first_name|Adaeze}',
    blocks: [
      'A panel compared results across teams, so the same work gets the same rating everywhere. Your rating is different from the one your manager first gave. The reason is with your result.',
      {
        facts: [
          ['Talk with {manager_first|Sarah}', '{talk_date|22 March 2027}'],
          ['Answer by', '{answer_by|3 April 2027}'],
        ],
      },
    ],
    button: 'See my result',
  },
  'AP-14': {
    name: 'Answer to your result',
    sentTo: 'Employee who has not answered',
    sentWhen: '7 days and 1 day before the last date',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'Have you read your result?',
    preview: 'Answer by {answer_by_short|3 April}.',
    heading: 'Please answer to your result',
    blocks: [
      'You can accept it, add a comment, or appeal. After {answer_by|3 April 2027} it is final.',
      { note: 'Saying that you have read it does not mean that you agree.' },
    ],
    button: 'Give my answer',
  },
  'AP-15': {
    name: 'Appeal received',
    sentTo: 'Employee who appeals',
    sentWhen: 'An appeal is sent',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'We have your appeal',
    preview: 'You get an answer by {decide_by_short|7 April}.',
    heading: 'We have your appeal',
    blocks: [
      'Someone who had no part in your review looks at it.',
      {
        facts: [
          ['Sent', '{sent_at|24 March 2027}'],
          ['Answer by', '{decide_by|7 April 2027}'],
        ],
      },
      'An appeal cannot lower your rating. You can take it back until {takeback_by|3 April 2027}.',
    ],
    button: 'See my appeal',
  },
  'AP-16': {
    name: 'Appeal to decide',
    sentTo: 'Person who decides the appeal',
    sentWhen: 'An appeal is given to a reviewer',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'An appeal for you to decide',
    preview: 'By {decide_by_short|7 April}.',
    heading: 'You were asked to decide an appeal',
    blocks: [
      'You had no part in this review, so you were chosen to look at it.',
      {
        facts: [
          ['Decide by', '{decide_by|7 April 2027}'],
          ['Given to you by', '{assigned_by|Dolapo Sanni}'],
        ],
      },
      'If you know the person too well to be fair, say so today and someone else takes over.',
    ],
    button: 'Read the appeal',
  },
  'AP-17': {
    name: 'Appeal decided',
    sentTo: 'Employee and line manager',
    sentWhen: 'The appeal is closed',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'There is an answer to your appeal',
    preview: 'Log in to read it.',
    heading: 'Your appeal has been decided',
    blocks: [
      '{decider|David Lee} read your appeal and the review. The decision and the reason are ready for you. This decision is final.',
    ],
    button: 'Read the decision',
  },
  'AP-18': {
    name: 'Dates changed',
    sentTo: 'Everyone still in the cycle',
    sentWhen: 'A cycle is paused, resumed, or its dates move',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'New dates for {cycle|2026 Annual Appraisal}',
    preview: '{change_line|You have more time.}',
    heading: 'The dates have changed',
    blocks: [
      {
        facts: [
          ['Stage', '{stage|Self-assessment}'],
          ['Was', '{old_date|12 December 2026}'],
          ['Now', '{new_date|19 December 2026}'],
        ],
      },
      '{reason|Many people were travelling, so everyone gets one more week.} What you already saved is still there.',
    ],
    button: 'See all dates',
  },
  'AP-19': {
    name: 'Reviews opened again',
    sentTo: 'Line manager',
    sentWhen: 'HR unlocks a submitted review',
    group: 'AP',
    kind: 'always',
    look: 'std',
    subject: 'You can change a review again',
    preview: 'Asked for by {asked_by|Dolapo Sanni}.',
    heading: 'A review is open again',
    blocks: [
      'The review of {employee|Tom Bergstrom} was unlocked, so you can correct it. When you send it, the second reviewer looks at it again.',
      { facts: [['Send by', '{due_date|18 January 2027}']] },
    ],
    button: 'Open the review',
  },
  'FB-01': {
    name: 'Choose who gives you feedback',
    sentTo: 'Person who gets feedback',
    sentWhen: 'A 360 cycle opens',
    group: 'FB',
    kind: 'choice',
    look: 'std',
    subject: 'Who should give you feedback?',
    preview: 'Suggest {min_raters|9} people by {due_date_short|4 December}.',
    heading: 'Choose who gives you feedback',
    blocks: [
      'Pick people who see your work often: your manager, colleagues, and people you lead.',
      {
        facts: [
          ['How many', 'About {min_raters|9}'],
          ['By', '{due_date|4 December 2026}'],
          ['Who agrees the list', '{manager|Daniel Okon}'],
        ],
      },
    ],
    button: 'Suggest people',
  },
  'FB-02': {
    name: 'Rater list to agree',
    sentTo: 'Line manager',
    sentWhen: 'The person sends the list',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject: 'Agree who gives {employee|Amaka Nwafor} feedback',
    preview: 'By {due_date_short|7 December}.',
    heading: '{employee|Amaka Nwafor} suggested {raters|9} people',
    blocks: [
      'Check that the list is a fair mix, not only friends. You can add or swap people.',
      { facts: [['Agree by', '{due_date|7 December 2026}']] },
    ],
    button: 'Look at the list',
  },
  'FB-03': {
    name: 'You were asked for feedback',
    sentTo: 'Rater',
    sentWhen: 'A rater is invited',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject: '{employee|Amaka Nwafor} would value your feedback',
    preview: '{duration|10 minutes}, by {due_date_short|20 December}.',
    heading: 'Will you give {employee|Amaka Nwafor} feedback?',
    blocks: [
      {
        facts: [
          ['Closes', '{due_date|20 December 2026}'],
          ['Takes about', '{duration|10 minutes}'],
        ],
      },
      {
        note: '{anonymity|Your answers are joined with those of at least two others. Your name is not shown. Only a line manager’s answers are named.}',
      },
    ],
    button: 'Give feedback',
    link: 'I cannot do this',
  },
  'FB-04': {
    name: 'Feedback still open',
    sentTo: 'Rater who has not answered',
    sentWhen: '7 days before, then daily until it closes',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject:
      'Feedback for {employee|Amaka Nwafor} closes on {due_date|20 December}',
    preview: 'About {duration|10 minutes}.',
    heading: 'Your feedback is still open',
    blocks: [
      '{admin_note|Your feedback for Leadership 360 is due by 20 December.}',
      '{employee|Amaka Nwafor} is not told who has or has not answered.',
    ],
    button: 'Give feedback',
    link: 'I cannot do this',
  },
  'FB-05': {
    name: 'No longer needed',
    sentTo: 'Raters who have not answered',
    sentWhen: 'A cycle is cancelled or a rater is removed',
    group: 'FB',
    kind: 'choice',
    look: 'std',
    subject: 'No feedback needed for {employee|Dami}',
    preview: 'Nothing left for you to do.',
    heading: 'Your feedback is no longer needed',
    blocks: [
      'You were asked to give feedback to {employee|Dami}. That request is closed. Thank you for being ready to help.',
    ],
  },
  'FB-06': {
    name: 'Report ready',
    sentTo: 'Person who gets feedback',
    sentWhen: 'The report is released',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject: 'Your 360 report is ready',
    preview: 'Read it before you talk with {manager_short|Daniel}.',
    heading: 'Your 360 report is ready',
    blocks: [
      'It shows where others see you as strong, and one or two places to grow. It has no effect on your rating or your pay.',
      {
        facts: [
          ['Talk with {manager|Daniel Okon}', '{talk_date|28 January 2027}'],
        ],
      },
    ],
    button: 'Read my report',
  },
  'FB-07': {
    name: 'Report to read first',
    sentTo: 'Line manager',
    sentWhen: '4 days before the person gets it',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject: '{employee|Amaka Nwafor}’s 360 report is open to you',
    preview:
      '{employee_first|Amaka} sees it on {release_date_short|25 January}.',
    heading: 'You can read {employee|Amaka Nwafor}’s report',
    blocks: [
      'Use the time to plan a good talk. {employee_first|Amaka} sees the report on {release_date|25 January 2027}.',
      { note: 'Please do not try to work out who wrote what.' },
    ],
    button: 'Read the report',
  },
  'FB-08': {
    name: 'Not enough answers',
    sentTo: 'Person who gets feedback',
    sentWhen: 'The cycle closes with too few answers',
    group: 'FB',
    kind: 'always',
    look: 'std',
    subject: 'About your 360 report',
    preview: 'There is no report this time.',
    heading: 'There is no report this time',
    blocks: [
      'Too few people answered to keep them anonymous, so we did not make a report. This says nothing about you or your work.',
      'You can take part again in the next cycle.',
    ],
    button: 'See what happens next',
  },
  'PP-01': {
    name: 'Plan to read',
    sentTo: 'Employee on an improvement plan',
    sentWhen: 'HR opens the plan, after a talk',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'A document from HR for you to read',
    preview: 'Please read it by {due_date_short|31 May}.',
    heading: 'Please read what we agreed',
    blocks: [
      'After your talk with {manager|Priscilla Jobi}, HR wrote down what was agreed and how you will be supported.',
      'Please confirm by {due_date|31 May 2027} that you have read it. That does not mean that you agree with it. You can add your own comment.',
    ],
    button: 'Read the document',
    link: 'Ask HR a question',
  },
  'PP-02': {
    name: 'Plan not read yet',
    sentTo: 'Employee who has not confirmed',
    sentWhen: '3 working days after, two times at most',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'A document from HR is still waiting',
    preview: 'Please read it by {due_date|31 May}.',
    heading: 'Have you had time to read it?',
    blocks: [
      'The document from HR is still open. If something in it is wrong or unclear, write that in your comment, or ask to talk it through.',
    ],
    button: 'Read the document',
    link: 'Ask to talk',
  },
  'PP-03': {
    name: 'Check-in tomorrow',
    sentTo: 'Employee and line manager',
    sentWhen: 'One day before a check-in',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'Your talk with {manager|Priscilla Jobi} is tomorrow',
    preview: '{meeting_time|10:00}.',
    heading: 'Your talk is tomorrow',
    blocks: [
      {
        facts: [
          ['When', '{meeting_date|4 June 2027}, {meeting_time|10:00}'],
          ['With', '{manager|Priscilla Jobi}'],
          ['Where', '{place|Meeting room 2}'],
        ],
      },
      'It helps to think about what went well, and what you still need.',
    ],
    button: 'Open my notes',
    link: 'Ask for another time',
  },
  'PP-04': {
    name: 'Plan extended',
    sentTo: 'Employee and line manager',
    sentWhen: 'HR adds time to the plan',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'A new date for what we agreed',
    preview: 'Please read it.',
    heading: 'You have more time',
    blocks: [
      'HR and {manager|Sarah Johnson} agreed to give you more time. The support stays the same.',
      { facts: [['New end date', '{new_end|30 June 2027}']] },
    ],
    button: 'See what changed',
  },
  'PP-05': {
    name: 'Plan finished',
    sentTo: 'Employee',
    sentWhen: 'The plan ends and the goals are met',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'What we agreed is done',
    preview: 'Thank you for your work.',
    heading: 'You did what we agreed',
    blocks: [
      '{manager|Sarah Johnson} and HR closed the plan on {closed_at|28 May 2027}. All targets were met. Thank you for the work you put into it.',
    ],
    button: 'See the closing note',
  },
  'PP-06': {
    name: 'Plan ended, please meet HR',
    sentTo: 'Employee',
    sentWhen: 'The plan ends and the goals are not met',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: '{hr_name|Dolapo Sanni} would like to meet you',
    preview: '{meeting_date_short|3 June}, {meeting_time|14:00}.',
    heading: 'Please come and talk with HR',
    blocks: [
      {
        facts: [
          ['When', '{meeting_date|3 June 2027}, {meeting_time|14:00}'],
          ['With', '{hr_name|Dolapo Sanni} and {manager|Sarah Johnson}'],
          ['Where', '{place|HR office}'],
        ],
      },
      'You can bring a colleague. If the time does not suit you, ask for another one.',
    ],
    button: 'Confirm this time',
    link: 'Ask for another time',
  },
  'PP-07': {
    name: 'Answer to a plan you asked for',
    sentTo: 'Line manager',
    sentWhen: 'HR opens or turns down a manager’s request',
    group: 'PP',
    kind: 'always',
    look: 'quiet',
    subject: 'HR answered your request',
    preview: 'About {request_id|request RQ-015}.',
    heading: 'HR answered your request',
    blocks: [
      'There is an answer to {request_id|request RQ-015}. It is confidential, so please read it after you log in.',
    ],
    button: 'Read the answer',
  },
  'PP-08': {
    name: 'Development plan for you',
    sentTo: 'Employee',
    sentWhen: 'A development plan is started or a template is assigned',
    group: 'PP',
    kind: 'choice',
    look: 'std',
    subject: 'Start your development plan',
    preview: 'Pick one or two goals.',
    heading: 'Where would you like to grow?',
    blocks: [
      {
        quote:
          '{note|Your 360 is a good starting point. Pick one or two of these goals, or write your own.}',
        by: '{assigned_by|Dolapo Sanni}',
      },
      {
        facts: [
          ['Plan', '{template|Leadership development}'],
          ['Runs', '{dates|7 June 2027 to 6 June 2028}'],
        ],
      },
      'It has no score and does not count towards your rating.',
    ],
    button: 'Choose my goals',
  },
  'PP-09': {
    name: 'Development plan shared',
    sentTo: 'Line manager',
    sentWhen: 'An employee shares a plan',
    group: 'PP',
    kind: 'choice',
    look: 'std',
    subject: '{employee|Tom Bergstrom} shared a development plan',
    preview: 'Read it and plan a talk.',
    heading: '{employee|Tom Bergstrom} wants to grow, and shared how',
    blocks: [
      {
        facts: [
          ['Goals', '{goal_count|3}'],
          ['Help needed', '{help_needed|One course, time with Finance}'],
        ],
      },
      'You do not have to approve it. Say what you can help with.',
    ],
    button: 'Read the plan',
  },
  'PP-10': {
    name: 'Development plan update',
    sentTo: 'Employee',
    sentWhen: 'No update for 90 days, once a month at most',
    group: 'PP',
    kind: 'choice',
    look: 'std',
    subject: 'How is your development plan going?',
    preview: 'A line or two is enough.',
    heading: 'How is it going?',
    blocks: [
      'It has been a while since your last update on {last_update|12 February 2027}. A line or two on where the goal stands is enough. If the goal no longer fits, change it.',
    ],
    button: 'Add an update',
  },
  'CR-01': {
    name: 'New course for you',
    sentTo: 'Employee',
    sentWhen: 'A required course is given, or a requested one is approved',
    group: 'CR',
    kind: 'always',
    look: 'std',
    subject: 'A course for you: {course|Data Protection Basics}',
    preview: 'By {due_date_short|18 December}.',
    heading: '{course|Data Protection Basics}',
    blocks: [
      {
        facts: [
          ['Why', '{reason|Everyone at Foundation takes it once a year}'],
          ['Finish by', '{due_date|18 December 2026}'],
          ['Takes about', '{duration|40 minutes}'],
        ],
      },
      'You can do it in parts.',
    ],
    button: 'Start the course',
  },
  'CR-02': {
    name: 'Course is due',
    sentTo: 'Employee who has not finished',
    sentWhen: '7 days and 1 day before the date',
    group: 'CR',
    kind: 'always',
    look: 'std',
    subject:
      '{course|Data Protection Basics} is due on {due_date_short|18 December}',
    preview: '{lessons_left|2} lessons left.',
    heading: '{lessons_left|2} lessons to go',
    blocks: [
      'Please finish {course|Data Protection Basics} by {due_date|18 December 2026}. You carry on where you stopped.',
    ],
    button: 'Carry on',
  },
  'CR-03': {
    name: 'Course passed',
    sentTo: 'Employee',
    sentWhen: 'The questions are passed',
    group: 'CR',
    kind: 'choice',
    look: 'standup',
    subject: 'You passed {course|Data Protection Basics}',
    preview: 'Your certificate is ready.',
    heading: 'You passed, {first_name|Tom}',
    blocks: [
      'You finished {course|Data Protection Basics} with {score|90%}. Your certificate is saved with your courses.',
      { facts: [['Valid until', '{valid_until|9 December 2027}']] },
    ],
    button: 'Get my certificate',
  },
  'CR-04': {
    name: 'Course not passed',
    sentTo: 'Employee',
    sentWhen: 'The questions are not passed',
    group: 'CR',
    kind: 'choice',
    look: 'std',
    subject: 'Try {course|Data Protection Basics} again',
    preview: 'You need {pass_mark|80%} to pass.',
    heading: 'Not this time',
    blocks: [
      'You answered {score|60%} right, and {pass_mark|80%} is needed. The page shows which lessons to look at again. You can try as often as you like.',
    ],
    button: 'Try again',
  },
  'CR-05': {
    name: 'Certificate runs out',
    sentTo: 'Employee',
    sentWhen: '30 days before a certificate runs out',
    group: 'CR',
    kind: 'always',
    look: 'std',
    subject: 'Your {course|Data Protection Basics} certificate runs out',
    preview: 'On {end_date|9 December 2027}.',
    heading: 'Time for a refresher',
    blocks: [
      'Your certificate for {course|Data Protection Basics} runs out on {end_date|9 December 2027}. The refresher takes about {duration|15 minutes}.',
    ],
    button: 'Renew my certificate',
  },
  'EX-01': {
    name: 'Resignation received',
    sentTo: 'Employee who resigns',
    sentWhen: 'A resignation is sent',
    group: 'EX',
    kind: 'always',
    look: 'quiet',
    subject: 'We have your resignation',
    preview: '{manager|Priscilla Jobi} confirms your last day.',
    heading: 'We have your resignation',
    blocks: [
      {
        facts: [
          ['Sent', '{sent_at|2 November 2026}'],
          ['Last day you asked for', '{last_day|30 November 2026}'],
          ['Next', '{manager|Priscilla Jobi} confirms the date'],
        ],
      },
      'You can take it back until {manager|Priscilla Jobi} confirms it.',
    ],
    button: 'See my resignation',
  },
  'EX-02': {
    name: 'Resignation to confirm',
    sentTo: 'Line manager and HR',
    sentWhen: 'A resignation is sent',
    group: 'EX',
    kind: 'always',
    look: 'quiet',
    subject: '{employee|Babalola Adedayo} sent you something important',
    preview: 'Please read it today.',
    heading: '{employee|Babalola Adedayo} has resigned',
    blocks: [
      {
        facts: [
          ['Last day asked for', '{last_day|30 November 2026}'],
          ['Notice', '{notice|4 weeks}'],
          ['Confirm by', '{due_date|5 November 2026}'],
        ],
      },
      'Please talk with {employee|Babalola Adedayo} before you confirm, and before you tell the team.',
    ],
    button: 'Read and confirm',
  },
  'EX-03': {
    name: 'Last day confirmed',
    sentTo: 'Employee who leaves',
    sentWhen: 'The manager confirms the last day',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: 'Your last day is {last_day_short|30 November}',
    preview: '{steps|5} steps before then.',
    heading: 'Your last day is {last_day|30 November 2026}',
    blocks: [
      '{manager|Priscilla Jobi} confirmed your last day. These steps are left:',
      {
        steps: [
          'Hand over your work',
          'Book your exit interview',
          'Sign your documents',
          'Give back company items',
          'Add a personal email, so you can still get your payslips',
        ],
      },
    ],
    button: 'See my steps',
  },
  'EX-04': {
    name: 'Step still open before leaving',
    sentTo: 'Employee who leaves',
    sentWhen: '7 and 2 days before a step is due',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: 'Before you leave: {step_lower|book your exit interview}',
    preview: 'By {due_date_short|20 November}.',
    heading: '{step|Book your exit interview}',
    blocks: [
      '{step_text|Dolapo Sanni has 5 free times this week. It takes about 30 minutes, and your answers help the people who stay.}',
      {
        facts: [
          ['Do it by', '{due_date|20 November 2026}'],
          ['Steps done', '{steps_done|1 of 6}'],
        ],
      },
    ],
    button: 'Do it now',
  },
  'EX-05': {
    name: 'Exit interview booked',
    sentTo: 'Employee and HR',
    sentWhen: 'A time is chosen or changed',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject:
      'Exit interview: {meeting_date_short|18 November}, {meeting_time|14:00}',
    preview: 'With {hr_name|Dolapo Sanni}.',
    heading: 'Your exit interview is booked',
    blocks: [
      {
        facts: [
          ['When', '{meeting_date|18 November 2026}, {meeting_time|14:00}'],
          ['With', '{hr_name|Dolapo Sanni}'],
          ['Takes about', '30 minutes'],
        ],
      },
      'You can look at the questions first. You do not have to answer all of them.',
    ],
    button: 'See the questions',
    link: 'Change the time',
  },
  'EX-06': {
    name: 'Work handed to you',
    sentTo: 'Colleague who takes over work',
    sentWhen: 'Work is handed over',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: '{employee|Babalola Adedayo} is handing work to you',
    preview: '{items|2} items, by {due_date_short|27 November}.',
    heading: '{employee|Babalola Adedayo} is handing work to you',
    blocks: [
      {
        facts: [
          ['Items', '{items|2}'],
          ['Ready by', '{due_date|27 November 2026}'],
        ],
      },
      'Read the notes and ask your questions while {employee|Babalola Adedayo} is still here.',
    ],
    button: 'See what I take over',
  },
  'EX-07': {
    name: 'Leaving task for you',
    sentTo: 'IT, Finance or facilities',
    sentWhen: 'Someone’s last day is confirmed',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: 'For {last_day|30 November}: {task_lower|close access}',
    preview: '{employee|Babalola Adedayo} leaves that day.',
    heading: '{task|Close access} for {employee|Babalola Adedayo}',
    blocks: [
      {
        facts: [
          ['Do it on', '{task_date|30 November 2026, 18:00}'],
          ['Not before', 'The last working day ends'],
          ['Asked by', '{asked_by|Dolapo Sanni}'],
        ],
      },
    ],
    button: 'Open task',
  },
  'EX-08': {
    name: 'Final pay confirmed',
    sentTo: 'Employee who leaves',
    sentWhen: 'Finance confirms the last pay',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: 'Your final pay is confirmed',
    preview: 'Log in to see it.',
    heading: 'Your final pay is confirmed',
    blocks: [
      'Finance worked out your last pay, with the leave you did not use.',
      {
        facts: [
          ['Paid on', '{pay_date|30 November 2026}'],
          ['Into', '{bank|Access Bank}, ending {account_end|4471}'],
        ],
      },
    ],
    button: 'See my final pay',
    link: 'Ask Payroll',
  },
  'EX-09': {
    name: 'Last day',
    sentTo: 'Employee who leaves, at the personal email',
    sentWhen: 'The morning of the last day',
    group: 'EX',
    kind: 'always',
    look: 'big-team',
    subject: 'Thank you, {first_name|Babalola}',
    preview: 'What stays open for you after today.',
    heading: 'Thank you for everything, {first_name|Babalola}',
    blocks: [
      'Today is your last day at {company|Foundation}. Your work email closes at {access_end|18:00}.',
      'You can still log in here for {read_only|12 months} with this email address, to get your payslips, letters and tax papers.',
    ],
    button: 'Get my documents',
  },
  'EX-10': {
    name: 'Contract ends soon',
    sentTo: 'Employee with an end date',
    sentWhen: '60 and 30 days before the contract ends',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject: 'Your contract ends on {end_date_short|31 December}',
    preview: 'What happens next.',
    heading: 'Your contract ends on {end_date|31 December 2026}',
    blocks: [
      '{next_step|Your contract will not be renewed. Your letter explains the end date, your last pay and your leave.}',
      '{manager|Priscilla Jobi} is there if you want to talk about it.',
    ],
    button: 'See my steps',
    link: 'Read my letter',
  },
  'EX-11': {
    name: 'Contract decision needed',
    sentTo: 'Line manager and HR',
    sentWhen: '90 days before a contract ends',
    group: 'EX',
    kind: 'always',
    look: 'std',
    subject:
      '{employee|Michael Green}’s contract ends on {end_date_short|31 December}',
    preview: 'Renew it or let it end?',
    heading: 'Renew {employee|Michael Green}’s contract, or let it end?',
    blocks: [
      {
        facts: [
          ['Contract ends', '{end_date|31 December 2026}'],
          ['Decide by', '{decide_by|1 November 2026}'],
        ],
      },
      'People need time to plan. Please decide early and tell {employee|Michael Green} yourself.',
    ],
    button: 'Make a decision',
  },
  'EX-12': {
    name: 'Employment ended by the company',
    sentTo: 'Employee, at the personal email too',
    sentWhen: 'HR issues the letter, after a meeting',
    group: 'EX',
    kind: 'always',
    look: 'quiet',
    subject: 'A letter from {company|Foundation}',
    preview: 'Please read it.',
    heading: 'Your letter is ready',
    blocks: [
      'As {hr_name|Dolapo Sanni} told you when you met, your letter is ready. It gives your last day, your final pay and how to ask for a review of the decision.',
      'You can still log in for {read_only|12 months} to get your documents. For any question, reply to this email. It goes to {hr_name|Dolapo Sanni}.',
    ],
    button: 'Read the letter',
  },
  'CO-01': {
    name: 'Company announcement',
    sentTo: 'Everyone, or chosen departments',
    sentWhen: 'HR posts an announcement',
    group: 'CO',
    kind: 'choice',
    look: 'std',
    subject: '{announcement_title|The Lagos office moves on 1 March}',
    preview: '{summary|What changes for you.}',
    heading: '{announcement_title|The Lagos office moves on 1 March}',
    blocks: [
      '{announcement_text|We are moving to a bigger space two streets away. Your desk, your team and your hours stay the same. We send the new address and parking details in February.}',
      {
        quote: '{sign_off|Come and see it on 15 January at 15:00.}',
        by: '{sender|Dolapo Sanni}, HR',
      },
    ],
    button: 'Read more',
  },
  'CO-02': {
    name: 'Policy changed',
    sentTo: 'Everyone the policy covers',
    sentWhen: 'A policy is published or changed',
    group: 'CO',
    kind: 'always',
    look: 'std',
    subject: 'Changed: {policy|Leave policy}',
    preview: 'From {start_date|1 January 2027}.',
    heading: 'Our {policy_lower|leave policy} is changing',
    blocks: [
      'From {start_date|1 January 2027}:',
      {
        steps: [
          '{change_1|You can carry over up to 5 days}',
          '{change_2|Carried days must be taken by 31 March}',
        ],
      },
      '{confirm_line|Please read it and confirm by 31 December 2026.}',
    ],
    button: 'Read the policy',
  },
  'CO-03': {
    name: 'Event invitation',
    sentTo: 'Invited people',
    sentWhen: 'An event is added to the calendar',
    group: 'CO',
    kind: 'choice',
    look: 'team-chat',
    subject: '{event|End of year lunch}, {event_date_short|18 December}',
    preview: 'Are you coming?',
    heading: '{event|End of year lunch}',
    blocks: [
      {
        facts: [
          ['When', '{event_date|18 December 2026}, {event_time|13:00}'],
          ['Where', '{place|Floor 1, 12 Marina, Lagos}'],
          ['Say by', '{answer_by|14 December 2026}'],
        ],
      },
    ],
    button: 'Say if I am coming',
  },
  'CO-04': {
    name: 'Birthday',
    sentTo: 'Employee who shares the date',
    sentWhen: 'The morning of the birthday',
    group: 'CO',
    kind: 'choice',
    look: 'founders',
    subject: 'Happy birthday, {first_name|Tom}',
    preview: 'From everyone at {company|Foundation}.',
    heading: 'Happy birthday, {first_name|Tom}',
    blocks: [
      '{birthday_message|Have a lovely day. We are glad that you are part of the team.}',
      { quote: '{sign_off|Everyone at Foundation}' },
    ],
  },
  'CO-05': {
    name: 'Work anniversary',
    sentTo: 'Employee',
    sentWhen: 'The date that the person joined',
    group: 'CO',
    kind: 'choice',
    look: 'big-team',
    subject: '{years|3} years at {company|Foundation}',
    preview: 'Thank you, {first_name|Tom}.',
    heading: '{years|3} years. Thank you, {first_name|Tom}',
    blocks: [
      'You joined {company|Foundation} on {join_date|9 December 2023}. {anniversary_message|Thank you for the work, the patience and the good questions.}',
    ],
    button: 'See my journey',
  },
  'CO-06': {
    name: 'Dates to remember in your team',
    sentTo: 'Line manager',
    sentWhen: 'Monday, if there is a date that week',
    group: 'CO',
    kind: 'choice',
    look: 'std',
    subject: 'This week: {employee_short|Tom}’s {moment|3 years with us}',
    preview: 'A short word means a lot.',
    heading: 'A date to remember this week',
    blocks: [
      {
        facts: [
          [
            '{employee|Tom Bergstrom}',
            '{moment|3 years with us}, {date|9 December}',
          ],
        ],
      },
      'You know best what suits this person. A few words in private are often enough.',
    ],
    button: 'See team dates',
  },
  'DG-01': {
    name: 'Your open tasks',
    sentTo: 'Everyone with open tasks',
    sentWhen: 'Monday 08:00, only if something is open',
    group: 'DG',
    kind: 'choice',
    look: 'std',
    subject: '{total|4} things to do this week',
    preview: 'First: {first_task|answer Sarah}.',
    heading: '{total|4} things to do this week',
    blocks: [
      {
        facts: [
          ['{task_1|Answer Sarah about your taxi}', '{due_1|Today}'],
          ['{task_2|Send your self-assessment}', '{due_2|12 December}'],
          ['{task_3|Data Protection Basics}', '{due_3|18 December}'],
          ['{task_4|Sign the handbook}', '{due_4|31 December}'],
        ],
      },
    ],
    button: 'See my tasks',
  },
  'DG-02': {
    name: 'Your team this week',
    sentTo: 'Line managers',
    sentWhen: 'Monday 08:00',
    group: 'DG',
    kind: 'choice',
    look: 'std',
    subject: 'Your team this week',
    preview: '{waiting|3} things wait for you.',
    heading: 'Your team this week',
    blocks: [
      {
        facts: [
          ['Waiting for your answer', '{waiting|3}'],
          ['Away this week', '{away|Tom Bergstrom, 9 to 10 December}'],
          ['Reviews to finish', '{reviews_left|12 of 18}'],
          ['New in the team', '{joiners|Nobody}'],
        ],
      },
    ],
    button: 'Open my team',
  },
  'DG-03': {
    name: 'HR this week',
    sentTo: 'HR',
    sentWhen: 'Monday 08:00',
    group: 'DG',
    kind: 'choice',
    look: 'std',
    subject: 'HR this week: {open_requests|14} open requests',
    preview: '{late|2} are late.',
    heading: 'HR this week',
    blocks: [
      {
        facts: [
          ['Open requests', '{open_requests|14}, {late|2} late'],
          ['People who join', '{joiners|1}'],
          ['People who leave', '{leavers|1}'],
          ['Documents that run out', '{expiring|4}'],
          ['Open tasks', '{tasks|6}'],
        ],
      },
    ],
    button: 'Open HR home',
  },
  'DG-04': {
    name: 'Cycle progress',
    sentTo: 'Performance admin',
    sentWhen: 'Weekly while a cycle runs',
    group: 'DG',
    kind: 'choice',
    look: 'std',
    subject: '{cycle|2026 Annual Appraisal}: {done|80%} done',
    preview: '{late|11} managers are late.',
    heading: '{cycle|2026 Annual Appraisal}, week {week|6}',
    blocks: [
      {
        facts: [
          ['Stage', '{stage|Manager review}'],
          ['Closes', '{stage_end|20 January 2027}'],
          ['Done', '{done|80%}'],
          ['Managers who are late', '{late|11}'],
        ],
      },
    ],
    button: 'See who is late',
  },
};
