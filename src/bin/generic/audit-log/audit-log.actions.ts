import { PermissionModule as M } from '../auth/enum/module.enum';

export interface AuditRoute {
  method: string;
  /** Route path without the `api/v1` prefix, with `:param` placeholders. */
  path: string;
  action: string;
  label: string;
  module: M | null;
}

type Row = [method: string, path: string, action: string, label: string];

const group = (module: M | null, prefix: string, rows: Row[]): AuditRoute[] =>
  rows.map(([method, path, action, label]) => ({
    method,
    path: `${prefix}/${path}`,
    action,
    label,
    module,
  }));

const ACCESS_CONTROL = group(M.SETTINGS, 'setting/access-control', [
  ['POST', 'role/create', 'role_created', 'Created role'],
  ['PATCH', 'role/update/:id', 'role_updated', 'Updated role'],
  ['DELETE', 'role/delete/:id', 'role_deleted', 'Deleted role'],
  ['POST', 'role/assign', 'role_assigned', 'Assigned role'],
  ['POST', 'role/remove', 'role_unassigned', 'Removed role assignment for'],
  ['POST', 'role/:roleId/users', 'admin_role_changed', 'Changed role for admins to'],
  ['POST', 'company-admin/create', 'company_admin_created', 'Added company admin'],
  ['PATCH', 'company-admin/update', 'company_admin_updated', 'Updated company admin'],
  // Refined by the `flag` query param, see USER_ROLE_FLAG_ACTIONS.
  ['PATCH', 'user-role/actions', 'admin_status_changed', 'Changed admin status for'],
]);

export const USER_ROLE_FLAG_ACTIONS: Record<
  string,
  { action: string; label: string }
> = {
  activate: { action: 'admin_activated', label: 'Activated admin' },
  de_activate: { action: 'admin_deactivated', label: 'Deactivated admin' },
  suspend: { action: 'admin_suspended', label: 'Suspended admin' },
};

export const LOGIN_PATH = 'auth/login';
export const LOGOUT_PATH = 'auth/logout';

const AUTH = group(null, 'auth', [
  ['POST', 'login', 'login', 'Logged in'],
  ['POST', 'logout', 'logout', 'Logged out'],
  ['POST', 'onboarding/organization', 'organization_created', 'Created organization'],
  ['POST', 'onboarding/products', 'products_selected', 'Selected products'],
  ['POST', 'change-password', 'password_changed', 'Changed password'],
  ['PUT', 'two-factor', 'two_factor_enabled', 'Turned on 2-step verification'],
  ['DELETE', 'two-factor', 'two_factor_disabled', 'Turned off 2-step verification'],
  ['DELETE', 'sessions/:sessionId', 'device_signed_out', 'Signed out a device'],
]);

const ACCOUNT = [
  ...group(null, 'account', [
    ['PATCH', 'admin/personal-info', 'personal_info_updated', 'Updated personal information'],
    ['PATCH', 'employee/personal-info', 'employee_personal_info_updated', 'Updated employee personal information'],
    ['POST', 'admin/avatar', 'avatar_updated', 'Updated profile photo'],
    ['POST', 'employee/avatar', 'employee_avatar_updated', 'Updated employee profile photo'],
    ['PATCH', 'admin/notification-preferences', 'notification_preferences_updated', 'Updated notification preferences'],
    ['PATCH', 'employee/notification-preferences', 'employee_notification_preferences_updated', 'Updated employee notification preferences'],
  ]),
  ...group(null, 'admin/notifications', [
    ['PATCH', 'read-all', 'notifications_read_all', 'Marked all notifications as read'],
    ['PATCH', 'read', 'notification_read', 'Marked notification as read'],
    ['POST', 'broadcast', 'broadcast_sent', 'Sent broadcast'],
  ]),
  ...group(null, 'notifications', [
    ['PATCH', 'read-all', 'employee_notifications_read_all', 'Marked all employee notifications as read'],
    ['PATCH', 'read', 'employee_notification_read', 'Marked employee notification as read'],
  ]),
  ...group(null, 'calendar/events', [
    ['POST', 'add', 'calendar_event_created', 'Created calendar event'],
    ['PATCH', 'update', 'calendar_event_updated', 'Updated calendar event'],
    ['DELETE', 'remove', 'calendar_event_deleted', 'Deleted calendar event'],
  ]),
  ...group(null, 'upload', [['POST', 'files', 'files_uploaded', 'Uploaded files']]),
];

const EMPLOYEES = [
  ...group(M.TALENT_MANAGEMENT, 'employees', [
    ['POST', 'create', 'employee_created', 'Created employee'],
    ['POST', 'role-change/:employeeId', 'employee_role_changed', 'Changed job role for'],
    ['POST', 'salary-change/:employeeId', 'employee_salary_changed', 'Changed salary for'],
    ['POST', 'save-draft/:employeeId', 'employee_draft_saved', 'Saved employee draft for'],
    ['PATCH', 'update', 'employee_updated', 'Updated employee'],
    ['PATCH', 'suspend/:employeeId', 'employee_suspended', 'Suspended employee'],
    ['PATCH', 'reactivate/:employeeId', 'employee_reactivated', 'Reactivated employee'],
    ['POST', 'invite', 'employee_invited', 'Invited employee'],
    ['POST', 'invite/accept', 'employee_invite_accepted', 'Accepted employee invite'],
    ['POST', 'invite/set-password', 'employee_password_set', 'Set employee password'],
  ]),
  ...group(M.ONBOARDING, 'employees/onboarding', [
    ['POST', 'basic-information', 'onboarding_basic_information_submitted', 'Submitted onboarding basic information'],
    ['POST', 'documents', 'onboarding_documents_submitted', 'Submitted onboarding documents'],
    ['POST', 'contract', 'onboarding_contract_submitted', 'Submitted onboarding contract'],
    ['POST', 'associated-contacts', 'onboarding_contacts_submitted', 'Submitted onboarding associated contacts'],
    ['POST', 'finance-information', 'onboarding_finance_information_submitted', 'Submitted onboarding finance information'],
  ]),
  ...group(M.ONBOARDING, 'onboarding/employee', [
    ['POST', 'add', 'onboarding_started', 'Started onboarding for'],
    ['PATCH', 'update', 'onboarding_updated', 'Updated onboarding for'],
    ['PATCH', 'cancel', 'onboarding_cancelled', 'Cancelled onboarding for'],
    ['POST', 'nudge', 'onboarding_nudged', 'Sent onboarding reminder to'],
  ]),
];

const OFFBOARDING = group(M.OFFBOARDING, 'offboarding/requests', [
  ['POST', 'initiate', 'offboarding_initiated', 'Initiated off-boarding for'],
  ['PATCH', 'update', 'offboarding_updated', 'Updated off-boarding for'],
  ['PATCH', 'step/update', 'offboarding_step_updated', 'Updated off-boarding step for'],
  ['PATCH', 'workflow/step/update', 'offboarding_workflow_step_updated', 'Updated off-boarding workflow step for'],
  ['PATCH', 'cancel', 'offboarding_cancelled', 'Cancelled off-boarding for'],
  ['PATCH', 'checklist/update', 'offboarding_checklist_updated', 'Updated exit checklist for'],
  ['PATCH', 'document/update', 'offboarding_document_updated', 'Updated exit document for'],
  ['PATCH', 'complete', 'offboarding_completed', 'Completed off-boarding for'],
  ['POST', 'nudge', 'offboarding_nudged', 'Sent off-boarding reminder to'],
  ['PATCH', 'your/document/update', 'own_offboarding_document_updated', 'Updated own exit document'],
  ['POST', 'resign', 'resignation_submitted', 'Submitted resignation'],
]);

const LEAVE = group(M.LEAVE, 'leave/requests', [
  ['PATCH', 'approve', 'leave_request_approved', 'Approved leave request for'],
  ['PATCH', 'reject', 'leave_request_rejected', 'Rejected leave request for'],
  ['POST', 'add', 'leave_request_created', 'Created leave request'],
  ['PATCH', 'update', 'leave_request_updated', 'Updated leave request'],
  ['PATCH', 'cancel', 'leave_request_cancelled', 'Cancelled leave request'],
]);

const REQUESTS = group(M.REQUESTS, 'requests', [
  ['POST', 'send', 'request_sent', 'Sent request'],
  ['POST', 'draft/save', 'request_draft_saved', 'Saved request draft'],
  ['PATCH', 'draft/update', 'request_draft_updated', 'Updated request draft'],
  ['DELETE', 'draft/delete', 'request_draft_deleted', 'Deleted request draft'],
  ['POST', 'approve', 'request_approved', 'Approved request'],
  ['POST', 'sign', 'request_signed', 'Signed request'],
  ['POST', 'decline', 'request_declined', 'Declined request'],
  ['POST', 'withdraw', 'request_withdrawn', 'Withdrew request'],
  ['POST', 'nudge', 'request_nudged', 'Sent request reminder'],
  ['PATCH', 'resend', 'request_resent', 'Resent request'],
  ['POST', 'self-service/send', 'self_service_request_sent', 'Sent self-service request'],
  ['POST', 'self-service/accept', 'self_service_request_accepted', 'Accepted self-service request'],
  ['POST', 'self-service/sign', 'self_service_request_signed', 'Signed self-service request'],
  ['POST', 'self-service/query', 'self_service_request_queried', 'Queried self-service request'],
  ['POST', 'self-service/withdraw', 'self_service_request_withdrawn', 'Withdrew self-service request'],
]);

const SETTINGS = [
  ...group(M.SETTINGS, 'setting/request-management', [
    ['POST', 'route/create', 'request_route_created', 'Created request route'],
    ['PATCH', 'route/update', 'request_route_updated', 'Updated request route'],
    ['DELETE', 'route/delete', 'request_route_deleted', 'Deleted request route'],
    ['POST', 'type/save', 'request_type_saved', 'Saved request type'],
    ['PATCH', 'type/update', 'request_type_updated', 'Updated request type'],
    ['PATCH', 'type/toggle', 'request_type_toggled', 'Toggled request type'],
    ['DELETE', 'type/delete', 'request_type_deleted', 'Deleted request type'],
    ['PATCH', 'reminder/update', 'request_reminder_updated', 'Updated request reminders'],
    ['POST', 'reminder/run', 'request_reminders_run', 'Ran request reminders'],
    ['POST', 'template/save', 'request_template_saved', 'Saved request template'],
    ['DELETE', 'template/delete', 'request_template_deleted', 'Deleted request template'],
    ['PATCH', 'templates-config/update', 'request_templates_config_updated', 'Updated request templates configuration'],
    ['PATCH', 'visibility/update', 'request_visibility_updated', 'Updated request visibility'],
    ['POST', 'workflow/add', 'request_workflow_created', 'Created request workflow'],
    ['PATCH', 'workflow/update', 'request_workflow_updated', 'Updated request workflow'],
    ['DELETE', 'workflow/delete', 'request_workflow_deleted', 'Deleted request workflow'],
  ]),
  ...group(M.SETTINGS, 'setting/offboarding', [
    ['POST', 'general/offboarding-type/add', 'offboarding_type_created', 'Added off-boarding type'],
    ['DELETE', 'general/offboarding-type/remove', 'offboarding_type_deleted', 'Removed off-boarding type'],
    ['POST', 'general/exit-reason/add', 'exit_reason_created', 'Added exit reason'],
    ['DELETE', 'general/exit-reason/remove', 'exit_reason_deleted', 'Removed exit reason'],
    ['POST', 'general/exit-checklist/add', 'exit_checklist_item_created', 'Added exit checklist item'],
    ['PATCH', 'general/exit-checklist/update', 'exit_checklist_item_updated', 'Updated exit checklist item'],
    ['DELETE', 'general/exit-checklist/remove', 'exit_checklist_item_deleted', 'Removed exit checklist item'],
    ['POST', 'exit-documents/employer-document/add', 'employer_exit_document_created', 'Added employer exit document'],
    ['PATCH', 'exit-documents/employer-document/update', 'employer_exit_document_updated', 'Updated employer exit document'],
    ['DELETE', 'exit-documents/employer-document/remove', 'employer_exit_document_deleted', 'Removed employer exit document'],
    ['POST', 'exit-documents/compliance-checklist/add', 'compliance_checklist_item_created', 'Added compliance checklist item'],
    ['PATCH', 'exit-documents/compliance-checklist/update', 'compliance_checklist_item_updated', 'Updated compliance checklist item'],
    ['DELETE', 'exit-documents/compliance-checklist/remove', 'compliance_checklist_item_deleted', 'Removed compliance checklist item'],
    ['POST', 'exit-documents/internal-verification/add', 'internal_verification_created', 'Added internal verification'],
    ['PATCH', 'exit-documents/internal-verification/update', 'internal_verification_updated', 'Updated internal verification'],
    ['DELETE', 'exit-documents/internal-verification/remove', 'internal_verification_deleted', 'Removed internal verification'],
    ['PATCH', 'exit-documents/data-retention/update', 'data_retention_updated', 'Updated data retention period'],
  ]),
  ...group(M.SETTINGS, 'setting/employee-profiles', [
    ['PATCH', 'general-settings/update', 'employee_profile_settings_updated', 'Updated employee profile settings'],
    ['POST', 'workflow/add', 'employee_workflow_created', 'Created employee workflow'],
    ['PATCH', 'workflow/reorder', 'employee_workflow_reordered', 'Reordered employee workflows'],
    ['PATCH', 'workflow/update', 'employee_workflow_updated', 'Updated employee workflow'],
    ['DELETE', 'workflow/delete', 'employee_workflow_deleted', 'Deleted employee workflow'],
    ['PATCH', 'workflow/complete', 'employee_workflow_completed', 'Completed employee workflow'],
    ['POST', 'workflow/responsible-parties/add', 'employee_workflow_responsible_parties_added', 'Added workflow responsible parties'],
    ['POST', 'pension-fund-administrators/add', 'pension_administrator_created', 'Added pension fund administrator'],
    ['PATCH', 'pension-fund-administrators/update', 'pension_administrator_updated', 'Updated pension fund administrator'],
    ['DELETE', 'pension-fund-administrators/delete', 'pension_administrator_deleted', 'Deleted pension fund administrator'],
  ]),
  ...group(M.SETTINGS, 'setting/organization', [
    ['PATCH', 'general-info/update', 'organization_info_updated', 'Updated organization information'],
    ['PATCH', 'business-details/update', 'business_details_updated', 'Updated business details'],
    ['PATCH', 'locations/update', 'locations_updated', 'Updated locations'],
    ['PATCH', 'organization-hierarchy/update', 'organization_hierarchy_updated', 'Updated organization hierarchy'],
    ['POST', 'policy-management/add', 'policy_created', 'Added policy'],
    ['PATCH', 'policy-management/update', 'policy_updated', 'Updated policy'],
    ['DELETE', 'policy-management/delete', 'policy_deleted', 'Deleted policy'],
    ['PATCH', 'branding/update', 'branding_updated', 'Updated branding'],
    ['PATCH', 'domain-prefix/update', 'domain_prefix_updated', 'Updated domain prefix'],
    ['PATCH', 'departments/update', 'department_updated', 'Updated department'],
    ['POST', 'departments/add', 'departments_created', 'Added departments'],
    ['POST', 'departments/add-single', 'department_created', 'Added department'],
    ['DELETE', 'departments/delete', 'department_deleted', 'Deleted department'],
    ['POST', 'job-titles/add', 'job_title_created', 'Added job title'],
    ['PATCH', 'job-titles/update', 'job_title_updated', 'Updated job title'],
    ['DELETE', 'job-titles/delete', 'job_title_deleted', 'Deleted job title'],
    ['PATCH', 'billing/update', 'billing_updated', 'Updated billing details'],
  ]),
  ...group(M.SETTINGS, 'setting/notifications', [
    ['PATCH', 'update', 'notification_settings_updated', 'Updated notification settings'],
  ]),
  ...group(M.SETTINGS, 'setting/onboarding', [
    ['PATCH', 'update', 'onboarding_settings_updated', 'Updated onboarding settings'],
    ['POST', 'documentation/document/add', 'onboarding_document_created', 'Added onboarding document'],
    ['PATCH', 'documentation/document/update', 'onboarding_document_updated', 'Updated onboarding document'],
    ['DELETE', 'documentation/document/delete', 'onboarding_document_deleted', 'Deleted onboarding document'],
    ['POST', 'employer-issued-document/add', 'employer_issued_document_created', 'Added employer-issued document'],
    ['PATCH', 'employer-issued-document/update', 'employer_issued_document_updated', 'Updated employer-issued document'],
    ['DELETE', 'employer-issued-document/delete', 'employer_issued_document_deleted', 'Deleted employer-issued document'],
  ]),
  ...group(M.SETTINGS, 'setting/leave-management', [
    ['PATCH', 'general-policy/update', 'leave_policy_updated', 'Updated leave policy'],
    ['POST', 'general-policy/leave-category/add', 'leave_category_created', 'Added leave category'],
    ['PATCH', 'general-policy/leave-category/update', 'leave_category_updated', 'Updated leave category'],
    ['DELETE', 'general-policy/leave-category/remove', 'leave_category_deleted', 'Removed leave category'],
    ['PATCH', 'entitlement/update', 'leave_entitlement_updated', 'Updated leave entitlement'],
    ['POST', 'entitlement/restricted-period/add', 'restricted_period_created', 'Added restricted leave period'],
    ['PATCH', 'entitlement/restricted-period/update', 'restricted_period_updated', 'Updated restricted leave period'],
    ['DELETE', 'entitlement/restricted-period/remove', 'restricted_period_deleted', 'Removed restricted leave period'],
  ]),
];

const PM = 'performance-management';
const PERFORMANCE = [
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/appraisals`, [
    ['POST', 'comments/add', 'appraisal_comment_created', 'Added appraisal comment'],
    ['DELETE', 'comments/remove', 'appraisal_comment_deleted', 'Deleted appraisal comment'],
    ['PATCH', 'self-assessment/submit', 'self_assessment_submitted', 'Submitted self assessment'],
    ['PATCH', 'manager-review/submit', 'manager_review_submitted', 'Submitted manager review'],
    ['PATCH', 'final-review/submit', 'final_review_submitted', 'Submitted final review'],
    ['PATCH', 'behavioural-assessment/submit', 'behavioural_assessment_submitted', 'Submitted behavioural assessment'],
    ['PATCH', 'goals/actuals/update', 'appraisal_goal_actuals_updated', 'Updated appraisal goal actuals'],
    ['PATCH', 'reroute', 'appraisal_rerouted', 'Rerouted appraisal'],
    ['POST', 'reset', 'appraisal_reset', 'Reset appraisal'],
    ['PATCH', 'calibrate', 'appraisal_calibrated', 'Calibrated appraisal'],
    ['POST', 'recompute', 'appraisal_recomputed', 'Recomputed appraisal'],
    ['POST', 'skip', 'appraisal_skipped', 'Skipped appraisal'],
    ['POST', 'participants/:participantId/send-reminder', 'appraisal_participant_reminder_sent', 'Sent appraisal reminder to participant'],
    ['POST', 'cycles/add', 'appraisal_cycle_created', 'Created appraisal cycle'],
    ['PATCH', 'cycles/update', 'appraisal_cycle_updated', 'Updated appraisal cycle'],
    ['DELETE', 'cycles/remove', 'appraisal_cycle_deleted', 'Deleted appraisal cycle'],
    ['POST', 'cycles/end', 'appraisal_cycle_ended', 'Ended appraisal cycle'],
    ['POST', 'cycles/publish-results', 'appraisal_results_published', 'Published appraisal results'],
    ['POST', 'cycles/participants/add', 'appraisal_participants_added', 'Added appraisal participants'],
    ['POST', 'cycles/participants/remove', 'appraisal_participants_removed', 'Removed appraisal participants'],
    ['POST', 'cycles/:cycleId/participants/send-reminder', 'appraisal_cycle_reminder_sent', 'Sent appraisal cycle reminders'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/calibration`, [
    ['POST', 'nine-box/potential', 'nine_box_potential_set', 'Set nine-box potential'],
    ['POST', 'nine-box/move', 'nine_box_moved', 'Moved employee in nine-box'],
    ['POST', 'nine-box/bulk-move', 'nine_box_bulk_moved', 'Moved employees in nine-box'],
    ['POST', 'board/calibrate', 'calibration_rating_set', 'Calibrated rating'],
    ['PATCH', 'board/justification', 'calibration_justification_updated', 'Updated calibration justification'],
    ['POST', 'board/bulk-calibrate', 'calibration_ratings_bulk_set', 'Bulk calibrated ratings'],
    ['PUT', 'board/targets', 'calibration_targets_updated', 'Updated calibration targets'],
    ['POST', 'sessions/add', 'calibration_session_created', 'Created calibration session'],
    ['PATCH', 'sessions/update', 'calibration_session_updated', 'Updated calibration session'],
    ['DELETE', 'sessions/remove', 'calibration_session_deleted', 'Deleted calibration session'],
    ['POST', 'sessions/start', 'calibration_session_started', 'Started calibration session'],
    ['POST', 'sessions/finalize', 'calibration_session_finalized', 'Finalized calibration session'],
    ['POST', 'sessions/lock', 'calibration_session_locked', 'Locked calibration session'],
    ['POST', 'sessions/close', 'calibration_session_closed', 'Closed calibration session'],
    ['POST', 'sessions/reopen', 'calibration_session_reopened', 'Reopened calibration session'],
    ['POST', 'sessions/duplicate', 'calibration_session_duplicated', 'Duplicated calibration session'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/goal-settings`, [
    ['POST', 'organisation-goals/add', 'organisation_goal_created', 'Created organisation goal'],
    ['PATCH', 'organisation-goals/update', 'organisation_goal_updated', 'Updated organisation goal'],
    ['DELETE', 'organisation-goals/remove', 'organisation_goal_deleted', 'Deleted organisation goal'],
    ['POST', 'department-goals/add', 'department_goal_created', 'Created department goal'],
    ['PATCH', 'department-goals/update', 'department_goal_updated', 'Updated department goal'],
    ['DELETE', 'department-goals/remove', 'department_goal_deleted', 'Deleted department goal'],
    ['POST', 'employee-goals/add', 'employee_goal_created', 'Created employee goal'],
    ['PATCH', 'employee-goals/update', 'employee_goal_updated', 'Updated employee goal'],
    ['DELETE', 'employee-goals/delete', 'employee_goal_deleted', 'Deleted employee goal'],
    ['POST', 'bulk-upload', 'goals_bulk_uploaded', 'Bulk uploaded goals'],
    ['PATCH', 'goals/progress', 'goal_progress_updated', 'Updated goal progress'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/360-feedback`, [
    ['POST', 'respondents/nominate', 'feedback_respondents_nominated', 'Nominated 360 feedback respondents'],
    ['POST', 'respondents/send-reminder', 'feedback_reminder_sent', 'Sent 360 feedback reminder'],
    ['POST', 'comments/add', 'feedback_comment_created', 'Added 360 feedback comment'],
    ['POST', 'cycles/add', 'feedback_cycle_created', 'Created 360 feedback cycle'],
    ['PATCH', 'cycles/update', 'feedback_cycle_updated', 'Updated 360 feedback cycle'],
    ['DELETE', 'cycles/remove', 'feedback_cycle_deleted', 'Deleted 360 feedback cycle'],
    ['POST', 'cycles/end', 'feedback_cycle_ended', 'Ended 360 feedback cycle'],
    ['POST', 'cycles/publish-results', 'feedback_results_published', 'Published 360 feedback results'],
  ]),
];

export const AUDIT_ROUTES: AuditRoute[] = [
  ...ACCESS_CONTROL,
  ...AUTH,
  ...ACCOUNT,
  ...EMPLOYEES,
  ...OFFBOARDING,
  ...LEAVE,
  ...REQUESTS,
  ...SETTINGS,
  ...PERFORMANCE,
];

/** Non-GET routes that change nothing, or are not performed by a signed-in admin. */
export const UNAUDITED_ROUTES = new Set([
  'POST requests/approval-chain/preview',
  'POST auth/signup',
  'POST auth/verify-email',
  'POST auth/resend-verification',
  'POST auth/refresh',
  'POST auth/forgot-password',
  'POST auth/reset-password',
]);

const compiled = AUDIT_ROUTES.map((route) => ({
  route,
  pattern: new RegExp(
    `^/api/v1/${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}/?$`,
    'i',
  ),
}));

export function matchAuditRoute(
  method: string,
  pathname: string,
): { route: AuditRoute; params: Record<string, string> } | null {
  for (const { route, pattern } of compiled) {
    if (route.method !== method) continue;
    const match = pattern.exec(pathname);
    if (match) return { route, params: { ...match.groups } };
  }
  return null;
}
