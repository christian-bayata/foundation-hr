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
    ['POST', 'evidence/add', 'performance_appraisals_evidence_add', 'Evidence added'],
    ['DELETE', 'evidence/remove', 'performance_appraisals_evidence_remove', 'Evidence removed'],
    ['POST', 'comments/add', 'performance_appraisals_comments_add', 'Comment added'],
    ['PATCH', 'self-assessment/save-draft', 'performance_appraisals_self_assessment_save_draft', 'Self-assessment saved'],
    ['PATCH', 'self-assessment/submit', 'performance_appraisals_self_assessment_submit', 'Self-assessment submitted'],
    ['PATCH', 'manager-review/save-draft', 'performance_appraisals_manager_review_save_draft', 'Manager review saved'],
    ['PATCH', 'manager-review/submit', 'performance_appraisals_manager_review_submit', 'Manager review submitted'],
    ['PATCH', 'second-review/agree', 'performance_appraisals_second_review_agree', 'Review agreed'],
    ['PATCH', 'second-review/send-back', 'performance_appraisals_second_review_send_back', 'Review sent back'],
    ['PATCH', 'second-review/reassign', 'performance_appraisals_second_review_reassign', 'Second reviewer changed'],
    ['POST', 'unlock-request', 'performance_appraisals_unlock_request', 'Unlock requested'],
    ['PATCH', 'unlock', 'performance_appraisals_unlock', 'Review unlocked'],
    ['PATCH', 'extend', 'performance_appraisals_extend', 'Due date extended'],
    ['PATCH', 'exempt', 'performance_appraisals_exempt', 'Person exempted'],
    ['PATCH', 'exempt/undo', 'performance_appraisals_exempt_undo', 'Exemption undone'],
    ['PATCH', 'sign-off/sign', 'performance_appraisals_sign_off_sign', 'Ratings signed'],
    ['PATCH', 'sign-off/return', 'performance_appraisals_sign_off_return', 'Ratings returned to the panel'],
    ['POST', 'release/schedule', 'performance_appraisals_release_schedule', 'Release scheduled'],
    ['PATCH', 'release/cancel', 'performance_appraisals_release_cancel', 'Release cancelled'],
    ['PATCH', 'acknowledge', 'performance_appraisals_acknowledge', 'Result acknowledged'],
    ['PATCH', 'conversations/plan', 'performance_appraisals_conversations_plan', 'Conversation planned'],
    ['PATCH', 'conversations/log', 'performance_appraisals_conversations_log', 'Appraisal conversation logged'],
    ['POST', 'appeals/add', 'performance_appraisals_appeals_add', 'Appeal opened'],
    ['PATCH', 'appeals/assign', 'performance_appraisals_appeals_assign', 'Appeal assigned'],
    ['PATCH', 'appeals/statement', 'performance_appraisals_appeals_statement', 'Statement added'],
    ['PATCH', 'appeals/decide', 'performance_appraisals_appeals_decide', 'Appeal decided'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/calibration/sessions`, [
    ['POST', 'add', 'performance_calibration_add', 'Calibration session created'],
    ['PATCH', 'update', 'performance_calibration_update', 'Calibration session updated'],
    ['PATCH', 'start', 'performance_calibration_start', 'Calibration session started'],
    ['PATCH', 'finalise', 'performance_calibration_finalise', 'Calibration session finalised'],
    ['PATCH', 'send-for-sign-off', 'performance_calibration_send_for_sign_off', 'Sent for sign-off'],
    ['PATCH', 'reopen', 'performance_calibration_reopen', 'Calibration session reopened'],
    ['POST', 'to-discuss/raise', 'performance_calibration_to_discuss_raise', 'Raised for discussion'],
    ['POST', 'to-discuss/notes/add', 'performance_calibration_to_discuss_notes_add', 'Calibration note added'],
    ['PATCH', 'to-discuss/keep', 'performance_calibration_to_discuss_keep', 'Rating kept'],
    ['PATCH', 'to-discuss/defer', 'performance_calibration_to_discuss_defer', 'Left for later'],
    ['POST', 'moves/propose', 'performance_calibration_moves_propose', 'Move proposed'],
    ['PATCH', 'moves/confirm', 'performance_calibration_moves_confirm', 'Move confirmed'],
    ['PATCH', 'moves/decline', 'performance_calibration_moves_decline', 'Move declined'],
    ['PATCH', 'moves/withdraw', 'performance_calibration_moves_withdraw', 'Move withdrawn'],
    ['PATCH', 'department-note', 'performance_calibration_department_note', 'Department note sent'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/cycles`, [
    ['POST', 'add', 'performance_cycles_add', 'Cycle created as a draft'],
    ['PATCH', 'update', 'performance_cycles_update', 'Cycle updated'],
    ['PATCH', 'publish', 'performance_cycles_publish', 'Cycle published'],
    ['PATCH', 'pause', 'performance_cycles_pause', 'Cycle paused'],
    ['PATCH', 'resume', 'performance_cycles_resume', 'Cycle resumed'],
    ['POST', 'duplicate', 'performance_cycles_duplicate', 'Cycle duplicated as a draft'],
    ['PATCH', 'archive', 'performance_cycles_archive', 'Cycle archived'],
    ['PATCH', 'restore', 'performance_cycles_restore', 'Cycle restored'],
    ['PATCH', 'cancel', 'performance_cycles_cancel', 'Cycle cancelled'],
    ['PATCH', 'stages/update', 'performance_cycles_stages_update', 'Stages updated'],
    ['POST', 'participants/preview', 'performance_cycles_participants_preview', 'Participants previewed'],
    ['PATCH', 'participants/update', 'performance_cycles_participants_update', 'Participants updated'],
    ['PATCH', 'second-reviewers/assign', 'performance_cycles_second_reviewers_assign', 'Second reviewers assigned'],
    ['POST', 'reminders/send', 'performance_cycles_reminders_send', 'Cycle reminder sent'],
    ['POST', 'message', 'performance_cycles_message', 'Message sent to cycle participants'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/360-feedback`, [
    ['POST', 'cycles/add', 'performance_360_cycles_add', '360 cycle created as a draft'],
    ['PATCH', 'cycles/update', 'performance_360_cycles_update', '360 cycle updated'],
    ['PATCH', 'cycles/publish', 'performance_360_cycles_publish', '360 cycle opened'],
    ['PATCH', 'cycles/close', 'performance_360_cycles_close', '360 cycle closed'],
    ['POST', 'subjects/add', 'performance_360_subjects_add', 'People added'],
    ['PATCH', 'subjects/exclude', 'performance_360_subjects_exclude', 'Person excluded'],
    ['PATCH', 'subjects/extend', 'performance_360_subjects_extend', 'Closing date extended'],
    ['POST', 'raters/nominate', 'performance_360_raters_nominate', 'Raters chosen'],
    ['PATCH', 'raters/approve', 'performance_360_raters_approve', 'Raters approved'],
    ['PATCH', 'raters/reject', 'performance_360_raters_reject', 'Rater rejected'],
    ['PATCH', 'raters/remove', 'performance_360_raters_remove', 'Rater removed'],
    ['POST', 'raters/remind', 'performance_360_raters_remind', '360 reminder sent'],
    ['PATCH', 'my-requests/save-draft', 'performance_360_my_requests_save_draft', 'Feedback saved'],
    ['PATCH', 'my-requests/submit', 'performance_360_my_requests_submit', 'Feedback submitted'],
    ['PATCH', 'my-requests/decline', 'performance_360_my_requests_decline', 'Feedback declined'],
    ['PATCH', 'reports/approve', 'performance_360_reports_approve', 'Report approved'],
    ['PATCH', 'reports/approve-all', 'performance_360_reports_approve_all', 'Reports approved'],
    ['PATCH', 'reports/pull-back', 'performance_360_reports_pull_back', 'Report held back'],
    ['PATCH', 'conversations/log', 'performance_360_conversations_log', '360 conversation logged'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/goals`, [
    ['POST', 'add', 'performance_goals_add', 'Goal added'],
    ['PATCH', 'update', 'performance_goals_update', 'Goal updated'],
    ['DELETE', 'remove', 'performance_goals_remove', 'Goal deleted'],
    ['POST', 'check-ins/add', 'performance_goals_check_ins_add', 'Progress updated'],
    ['PATCH', 'submit', 'performance_goals_submit', 'Goals submitted'],
    ['PATCH', 'approve', 'performance_goals_approve', 'Goals approved'],
    ['PATCH', 'send-back', 'performance_goals_send_back', 'Goals sent back'],
    ['PATCH', 'publish', 'performance_goals_publish', 'Goals published'],
    ['POST', 'bulk-upload', 'performance_goals_bulk_upload', 'Goals uploaded in bulk'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/improvement-plans`, [
    ['POST', 'requests/add', 'performance_improvement_plans_requests_add', 'Plan requested'],
    ['PATCH', 'requests/withdraw', 'performance_improvement_plans_requests_withdraw', 'Request withdrawn'],
    ['PATCH', 'requests/approve', 'performance_improvement_plans_requests_approve', 'Request approved and plan drafted'],
    ['PATCH', 'requests/decline', 'performance_improvement_plans_requests_decline', 'Request declined'],
    ['POST', 'add', 'performance_improvement_plans_add', 'Plan drafted'],
    ['PATCH', 'update', 'performance_improvement_plans_update', 'Plan updated'],
    ['PATCH', 'open', 'performance_improvement_plans_open', 'Plan opened'],
    ['PATCH', 'acknowledge', 'performance_improvement_plans_acknowledge', 'Improvement plan acknowledged'],
    ['PATCH', 'record-meeting', 'performance_improvement_plans_record_meeting', 'Improvement plan meeting recorded'],
    ['POST', 'check-ins/add', 'performance_improvement_plans_check_ins_add', 'Check-in recorded'],
    ['POST', 'employee-notes/add', 'performance_improvement_plans_employee_notes_add', 'Employee note added to improvement plan'],
    ['PATCH', 'support/confirm', 'performance_improvement_plans_support_confirm', 'Support confirmed'],
    ['PATCH', 'pause', 'performance_improvement_plans_pause', 'Plan paused'],
    ['PATCH', 'resume', 'performance_improvement_plans_resume', 'Plan resumed'],
    ['PATCH', 'extend', 'performance_improvement_plans_extend', 'Plan extended'],
    ['PATCH', 'change-manager', 'performance_improvement_plans_change_manager', 'Plan manager changed'],
    ['PATCH', 'close', 'performance_improvement_plans_close', 'Plan closed'],
    ['PATCH', 'cancel', 'performance_improvement_plans_cancel', 'Plan cancelled'],
    ['PATCH', 'nudge', 'performance_improvement_plans_nudge', 'Improvement plan reminder sent'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/development-plans`, [
    ['POST', 'add', 'performance_development_plans_add', 'Development plan started'],
    ['PATCH', 'update', 'performance_development_plans_update', 'Development plan updated'],
    ['PATCH', 'agree', 'performance_development_plans_agree', 'Development plan agreed'],
    ['PATCH', 'privacy', 'performance_development_plans_privacy', 'Plan privacy changed'],
    ['POST', 'updates/add', 'performance_development_plans_updates_add', 'Update added'],
    ['POST', 'conversations/add', 'performance_development_plans_conversations_add', 'Development conversation logged'],
    ['POST', 'suggestions/add', 'performance_development_plans_suggestions_add', 'Goal suggested'],
    ['PATCH', 'suggestions/answer', 'performance_development_plans_suggestions_answer', 'Suggestion answered'],
    ['POST', 'support/offer', 'performance_development_plans_support_offer', 'Support offered'],
    ['PATCH', 'support/answer', 'performance_development_plans_support_answer', 'Offer answered'],
    ['POST', 'templates/add', 'performance_development_plans_templates_add', 'Template created'],
    ['PATCH', 'templates/update', 'performance_development_plans_templates_update', 'Template updated'],
    ['PATCH', 'templates/publish', 'performance_development_plans_templates_publish', 'Template published'],
    ['PATCH', 'templates/archive', 'performance_development_plans_templates_archive', 'Template archived'],
    ['POST', 'templates/assign', 'performance_development_plans_templates_assign', 'Template assigned'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/reports`, [
    ['POST', 'schedules/add', 'performance_reports_schedules_add', 'Report scheduled'],
    ['DELETE', 'schedules/remove', 'performance_reports_schedules_remove', 'Report schedule removed'],
  ]),
  ...group(M.PERFORMANCE_MANAGEMENT, `${PM}/settings`, [
    ['PATCH', 'update', 'performance_settings_update', 'Performance settings updated'],
    ['POST', 'reset', 'performance_settings_reset', 'Performance settings reset'],
    ['POST', 'question-sets/add', 'performance_settings_question_sets_add', 'Question set created'],
    ['PATCH', 'question-sets/update', 'performance_settings_question_sets_update', 'Question set updated'],
    ['DELETE', 'question-sets/remove', 'performance_settings_question_sets_remove', 'Question set deleted'],
    ['POST', 'question-sets/duplicate', 'performance_settings_question_sets_duplicate', 'Question set duplicated'],
    ['PATCH', 'question-sets/publish', 'performance_settings_question_sets_publish', 'Question set published'],
    ['PATCH', 'question-sets/archive', 'performance_settings_question_sets_archive', 'Question set archived'],
    ['POST', 'question-sets/questions/add', 'performance_settings_question_sets_questions_add', 'Question added'],
    ['PATCH', 'question-sets/questions/update', 'performance_settings_question_sets_questions_update', 'Question updated'],
    ['DELETE', 'question-sets/questions/remove', 'performance_settings_question_sets_questions_remove', 'Question removed'],
    ['POST', 'competencies/add', 'performance_settings_competencies_add', 'Competency added'],
    ['PATCH', 'perspective-weights/update', 'performance_settings_perspective_weights_update', 'Scorecard weights updated'],
    ['DELETE', 'perspective-weights/remove', 'performance_settings_perspective_weights_remove', 'Scorecard weights set back to the standard'],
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
