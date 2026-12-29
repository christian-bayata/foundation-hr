# Off-boarding data retention

How `offboardingDocuments.dataRetentionPeriod` is applied. Implemented in
`src/bin/core_hr/offboarding/data-retention.service.ts`.

## Approach: anonymise

Records of former employees are anonymised in place and their uploaded files
are deleted. Rows are not deleted, because leave records, requests and reports
reference the employee and the exit by id and would be left dangling.

Anonymisation and file deletion cannot be undone.

## When

A record is due once `ExitTracking.completedAt` plus the organization's current
retention period (`6_months`, `1_year`, `2_years`, `3_years`) is in the past.
The period is read on every run, so changing it applies to records already
stored.

## What is changed

| Record | Change |
|---|---|
| Employee profile | Name and email replaced; personal details, address, academic and finance information, contacts, contract details, salary and login credentials cleared |
| Employee documents, avatar, signed contract | References cleared and files deleted from Cloudinary |
| Off-boarding request | Employee name and email replaced; reason, details, attachments, issued letter and step comments cleared |
| Exit tracking (checklists, exit documents) | Uploaded attachments and completer names on the attestations cleared; `anonymisedAt` set |

A file is deleted only if it is in our Cloudinary folder and no other employee
or user references it. Organization-owned exit document templates are kept.

## What is not touched

- Active employees, including anyone reactivated or rehired
- Off-boarding that is in progress or cancelled
- Employees with another exit that is open or still inside the period
- Onboarding records
- Leave records
- General requests
- Copies of a name held in other records, such as activity or audit logs

## Running it

The job runs every 6 hours, only when `DATA_RETENTION_JOB_ENABLED=true`. It is
off by default. Before enabling it in an environment, review which
organizations already have a retention period saved: their older exits are
anonymised on the first run.

# Performance data retention

Implemented in `src/bin/performance_mgt/shared/jobs/retention.service.ts`. It
follows the `retention` section of the performance settings and uses the same
`DATA_RETENTION_JOB_ENABLED=true` switch. It also needs the performance jobs,
which `PERFORMANCE_JOBS_ENABLED=false` turns off.

An organization that has never saved its retention settings is left alone, even
though the settings page shows defaults.

| Record | Counted from | When the period ends |
|---|---|---|
| Appraisals, with their goals, appeals and calibration notes | Cycle closing, or the person's last day | Deleted, or kept as scores without names or text |
| Evidence attached to appraisals | Cycle closing, or the person's last day | Links removed; the uploaded files stay in Cloudinary |
| 360 responses | 360 cycle closing | Deleted, or kept as ratings without text |
| Improvement plans | Plan closing (`improvementPlans.keepRecordMonths`) | Deleted, once that section has been saved |

This cannot be undone. Development plans and activity history are not touched.
