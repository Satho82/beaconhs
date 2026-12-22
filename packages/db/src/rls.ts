import { sql } from 'drizzle-orm'
import {
  actionAuditPredicate,
  actionAssigneePredicate,
  actionChildPredicate,
  hospitalityHandoverChildPredicate,
  hospitalityHandoverPropertyPredicate,
  hospitalityMeterChildPredicate,
  hospitalityMeterPropertyPredicate,
  incidentChildPredicate,
  incidentInjuryTypeAssignmentPredicate,
  incidentPropertyPredicate,
  maintenanceIssueAttachmentPredicate,
  maintenanceIssuePropertyPredicate,
  actionPropertyPredicate,
  reportArtifactPropertyPredicate,
  inspectionPropertyPredicate,
  inspectionChildPredicate,
  compliancePropertyPredicate,
  complianceChildPredicate,
  directPropertyPredicate,
  peoplePropertyPredicate,
  orgUnitPropertyPredicate,
  ppeItemPropertyPredicate,
  propertyParentPredicate,
  reportSchedulePropertyPredicate,
  sitePropertyPredicate,
} from './action-property-policy'
import { superDb, type Database } from './client'

// Every tenant-owned table enforces isolation with FORCE ROW LEVEL SECURITY and
// the policy:
//   tenant_id = current_setting('app.tenant_id')::uuid
// Application code runs every tenant query inside withTenant(), which sets
// app.tenant_id for the transaction. Cross-tenant / super-admin access uses a
// dedicated BYPASSRLS role (beaconhs_super) via withSuperAdmin() — the bypass is
// a ROLE attribute now, not a GUC, so the policy carries no "OR bypass" branch
// (an OR against a session setting is not index-usable and forces a seq scan).

export async function withTenant<T>(
  db: Database,
  tenantId: string,
  fn: (tx: Database) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`)
    await tx.execute(sql`SELECT set_config('app.action_scope_mode', 'tenant', true),
      set_config('app.action_property_ids', '[]', true)`)
    return fn(tx as unknown as Database)
  })
}

// Cross-tenant / super-admin access. Always runs on the dedicated BYPASSRLS pool
// (superDb / beaconhs_super). The first parameter is retained so existing call
// sites — withSuperAdmin(db, fn) — keep compiling unchanged; the connection
// itself always comes from superDb, never the passed handle.
export async function withSuperAdmin<T>(
  _db: Database,
  fn: (tx: Database) => Promise<T>,
): Promise<T> {
  return superDb.transaction(async (tx) => {
    return fn(tx as unknown as Database)
  })
}

// SQL to install on every tenant-scoped table after migrations.
// Generate via drizzle-kit then append this.
//
// FORCE ROW LEVEL SECURITY is defense in depth: runtime app traffic uses a
// non-owner DML role, while a separate NOLOGIN role owns application objects.
// FORCE ensures even the owner cannot accidentally query tenant rows outside
// the policy. Cross-tenant access goes through the dedicated BYPASSRLS role
// (beaconhs_super); a PostgreSQL superuser still bypasses regardless.
//
// The normal predicate is a SINGLE equality on purpose:
// `tenant_id = current_setting('app.tenant_id')`.
// current_setting() is STABLE, so the planner can push this into an index Cond and use the
// (tenant_id, …) composite indexes. The previous "OR current_setting('app.bypass_rls') = 'on'"
// branch made the whole predicate non-sargable — every RLS-only query degraded to a Seq Scan.
// Bypass is now a ROLE attribute (beaconhs_super), so it needs no branch in the policy.
//
// DROP POLICY IF EXISTS makes this idempotent, so re-running migrate cleanly re-applies the policy
// + FORCE flag instead of erroring on "policy already exists".
//
// nullif(current_setting('app.tenant_id', true), '')::uuid — a custom GUC reverts to '' (empty
// string), not NULL, after a SET LOCAL ends on a pooled connection. Casting ''::uuid throws 22P02,
// and any RLS-evaluated query on a pooled connection could otherwise crash when
// no tenant is set. nullif maps
// '' → NULL so the cast is safe and the row simply does not match (no rows, not an error).
const TENANT_ID_SQL = `nullif(current_setting('app.tenant_id', true), '')::uuid`
const ACTION_SCOPE_MODE_SQL = `current_setting('app.action_scope_mode', true)`
const ACTION_PROPERTY_IDS_SQL = `coalesce(nullif(current_setting('app.action_property_ids', true), ''), '[]')::jsonb`

/** Tenant configuration is readable in a property scope only when it is
 * tenant-wide (no applicability rows) or applies to one of the assigned
 * properties. Configuration child tables inherit their identity's boundary. */
function configurationApplicabilityPredicate(table: string, configurationColumn: string): string {
  return `(${ACTION_SCOPE_MODE_SQL} = 'tenant' OR (
    ${ACTION_SCOPE_MODE_SQL} = 'property' AND (
      NOT EXISTS (SELECT 1 FROM tenant_configuration_property_applicability all_applicability
        WHERE all_applicability.tenant_id=${table}.tenant_id
          AND all_applicability.configuration_id=${table}.${configurationColumn})
      OR EXISTS (SELECT 1 FROM tenant_configuration_property_applicability assigned_applicability
        WHERE assigned_applicability.tenant_id=${table}.tenant_id
          AND assigned_applicability.configuration_id=${table}.${configurationColumn}
          AND ${ACTION_PROPERTY_IDS_SQL} ? assigned_applicability.property_id::text)
    )
  ))`
}

/** Tables whose RLS proves hotel ownership for restricted reporting principals.
 * Dynamic analytics must fail closed to this inventory instead of treating
 * tenant isolation as property provenance. */
export const PROPERTY_REPORTING_TABLES = new Set([
  'org_units',
  'hospitality_properties',
  'hospitality_buildings',
  'hospitality_floors',
  'hospitality_rooms',
  'risk_assessments',
  'risk_hazards',
  'risk_assessment_signoffs',
  'risk_assessment_versions',
  'compliance_planner_schedule_versions',
  'compliance_planner_items',
  'compliance_planner_records',
  'compliance_planner_evidence',
  'maintenance_issues',
  'maintenance_issue_attachments',
  'maintenance_work_orders',
  'operational_task_schedules',
  'operational_task_occurrences',
  'operational_task_lifecycle_events',
  'manager_signoffs',
  'hospitality_handovers',
  'hospitality_handover_comments',
  'hospitality_handover_acknowledgements',
  'hospitality_handover_attachments',
  'hospitality_meters',
  'hospitality_meter_tariffs',
  'hospitality_meter_readings',
  'incidents',
  'incident_injuries',
  'incident_lost_time_events',
  'incident_attachments',
  'incident_people',
  'incident_events',
  'incident_contributing_factors',
  'incident_root_cause_whys',
  'incident_preventative_steps',
  'incident_injury_type_assignments',
  'inspection_records',
  'inspection_record_attachments',
  'inspection_record_criteria',
  'equipment_inspection_records',
  'equipment_inspection_record_attachments',
  'equipment_inspection_record_criteria',
  'compliance_obligations',
  'compliance_audience',
  'compliance_dispatches',
  'compliance_status',
  'corrective_actions',
  'ca_photos',
  'ca_complete_steps',
  'form_responses',
  'journal_entries',
  'hazid_assessments',
  'ppe_inspections',
  'ppe_items',
  'ppe_issues',
  'ppe_issue_reports',
  'equipment_items',
  'people',
  'people_assignments',
  'training_records',
  'report_schedules',
  'report_runs',
  'report_run_deliveries',
])

export const RLS_POLICY_SQL = (table: string) => {
  const reset = `
ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ${table};
DROP POLICY IF EXISTS tenant_write_insert ON ${table};
DROP POLICY IF EXISTS tenant_write_update ON ${table};
DROP POLICY IF EXISTS tenant_write_delete ON ${table};`

  if (
    [
      'approval_workflows',
      'approval_requests',
      'approval_stages',
      'approval_decisions',
      'approval_events',
      'approval_financial_sources',
      'approval_workflow_rules',
      'approval_documents',
      'approval_activity',
    ].includes(table)
  ) {
    return `${reset}
CREATE POLICY tenant_isolation ON ${table} USING (
  tenant_id = ${TENANT_ID_SQL}
  AND EXISTS (SELECT 1 FROM hospitality_properties p
    WHERE p.tenant_id=${table}.tenant_id AND p.id=${table}.property_id AND p.deleted_at IS NULL)
  AND (${ACTION_SCOPE_MODE_SQL}='tenant' OR
    (${ACTION_SCOPE_MODE_SQL}='property' AND ${ACTION_PROPERTY_IDS_SQL} ? property_id::text))
);`
  }

  // report_definitions deliberately contains both globally readable built-ins
  // (tenant_id IS NULL) and tenant-owned custom reports. Global rows must be
  // selectable through ordinary tenant joins, but runtime roles must never be
  // able to insert, update, or delete them. Separate command policies preserve
  // that read-only global union without weakening writes.
  if (
    table === 'report_definitions' ||
    table === 'risk_templates' ||
    table === 'risk_template_families'
  ) {
    return `${reset}
CREATE POLICY tenant_isolation ON ${table}
  FOR SELECT
  USING (tenant_id IS NULL OR tenant_id = ${TENANT_ID_SQL});
CREATE POLICY tenant_write_insert ON ${table}
  FOR INSERT
  WITH CHECK (tenant_id = ${TENANT_ID_SQL});
CREATE POLICY tenant_write_update ON ${table}
  FOR UPDATE
  USING (tenant_id = ${TENANT_ID_SQL})
  WITH CHECK (tenant_id = ${TENANT_ID_SQL});
CREATE POLICY tenant_write_delete ON ${table}
  FOR DELETE
  USING (tenant_id = ${TENANT_ID_SQL});
`
  }

  const actionScope =
    table === 'tenant_configurations'
      ? configurationApplicabilityPredicate(table, 'id')
      : table === 'tenant_configuration_versions' || table === 'tenant_configuration_form_templates'
        ? configurationApplicabilityPredicate(table, 'configuration_id')
        : table === 'tenant_configuration_property_applicability'
          ? directPropertyPredicate(table)
          : table === 'org_units'
            ? orgUnitPropertyPredicate()
            : table === 'inspection_records' || table === 'equipment_inspection_records'
              ? inspectionPropertyPredicate(table)
              : table === 'inspection_record_attachments' || table === 'inspection_record_criteria'
                ? inspectionChildPredicate(table, 'inspection_records')
                : table === 'equipment_inspection_record_attachments' ||
                    table === 'equipment_inspection_record_criteria'
                  ? inspectionChildPredicate(table, 'equipment_inspection_records')
                  : table === 'compliance_obligations'
                    ? compliancePropertyPredicate()
                    : [
                          'compliance_audience',
                          'compliance_dispatches',
                          'compliance_status',
                        ].includes(table)
                      ? complianceChildPredicate(table)
                      : table === 'corrective_actions'
                        ? actionPropertyPredicate()
                        : table === 'ca_photos' || table === 'ca_complete_steps'
                          ? actionChildPredicate(table)
                          : table === 'incidents'
                            ? incidentPropertyPredicate()
                            : table === 'incident_injury_type_assignments'
                              ? incidentInjuryTypeAssignmentPredicate()
                              : [
                                    'incident_injuries',
                                    'incident_lost_time_events',
                                    'incident_attachments',
                                    'incident_people',
                                    'incident_events',
                                    'incident_contributing_factors',
                                    'incident_root_cause_whys',
                                    'incident_preventative_steps',
                                  ].includes(table)
                                ? incidentChildPredicate(table)
                                : table === 'maintenance_issues'
                                  ? maintenanceIssuePropertyPredicate()
                                  : table === 'maintenance_issue_attachments'
                                    ? maintenanceIssueAttachmentPredicate()
                                    : table === 'maintenance_work_orders'
                                      ? propertyParentPredicate(
                                          table,
                                          'maintenance_issues',
                                          'issue_id',
                                        )
                                      : table === 'hospitality_handovers'
                                        ? hospitalityHandoverPropertyPredicate()
                                        : table === 'hospitality_meters'
                                          ? hospitalityMeterPropertyPredicate()
                                          : table === 'hospitality_meter_tariffs' ||
                                              table === 'hospitality_meter_readings'
                                            ? hospitalityMeterChildPredicate(table)
                                            : table === 'hospitality_handover_comments' ||
                                                table === 'hospitality_handover_acknowledgements' ||
                                                table === 'hospitality_handover_attachments'
                                              ? hospitalityHandoverChildPredicate(table)
                                              : table === 'risk_assessments' ||
                                                  table === 'risk_assessment_signoffs' ||
                                                  table ===
                                                    'compliance_planner_schedule_versions' ||
                                                  table === 'compliance_planner_items' ||
                                                  table === 'compliance_planner_records' ||
                                                  table === 'compliance_planner_evidence' ||
                                                  table === 'operational_task_schedules' ||
                                                  table === 'manager_signoffs' ||
                                                  table === 'hospitality_buildings'
                                                ? directPropertyPredicate(table)
                                                : table === 'risk_hazards' ||
                                                    table === 'risk_assessment_versions'
                                                  ? propertyParentPredicate(
                                                      table,
                                                      'risk_assessments',
                                                      'assessment_id',
                                                    )
                                                  : table === 'operational_task_occurrences'
                                                    ? propertyParentPredicate(
                                                        table,
                                                        'operational_task_schedules',
                                                        'schedule_id',
                                                      )
                                                    : table === 'operational_task_lifecycle_events'
                                                      ? propertyParentPredicate(
                                                          table,
                                                          'operational_task_occurrences',
                                                          'occurrence_id',
                                                        )
                                                      : table === 'hospitality_properties'
                                                        ? directPropertyPredicate(table, 'id')
                                                        : table === 'hospitality_floors'
                                                          ? propertyParentPredicate(
                                                              table,
                                                              'hospitality_buildings',
                                                              'building_id',
                                                            )
                                                          : table === 'hospitality_rooms'
                                                            ? propertyParentPredicate(
                                                                table,
                                                                'hospitality_floors',
                                                                'floor_id',
                                                              )
                                                            : table === 'form_responses' ||
                                                                table === 'journal_entries' ||
                                                                table === 'hazid_assessments' ||
                                                                table === 'ppe_inspections'
                                                              ? sitePropertyPredicate(table)
                                                              : table === 'ppe_items'
                                                                ? ppeItemPropertyPredicate()
                                                                : table === 'ppe_issues' ||
                                                                    table === 'ppe_issue_reports'
                                                                  ? propertyParentPredicate(
                                                                      table,
                                                                      'ppe_items',
                                                                      'item_id',
                                                                    )
                                                                  : table === 'equipment_items'
                                                                    ? sitePropertyPredicate(
                                                                        table,
                                                                        'current_site_org_unit_id',
                                                                      )
                                                                    : table === 'people'
                                                                      ? peoplePropertyPredicate()
                                                                      : table ===
                                                                          'people_assignments'
                                                                        ? sitePropertyPredicate(
                                                                            table,
                                                                            'org_unit_id',
                                                                          )
                                                                        : table ===
                                                                            'training_records'
                                                                          ? propertyParentPredicate(
                                                                              table,
                                                                              'people',
                                                                              'person_id',
                                                                            )
                                                                          : table ===
                                                                              'report_schedules'
                                                                            ? reportSchedulePropertyPredicate()
                                                                            : table ===
                                                                                'report_runs'
                                                                              ? reportArtifactPropertyPredicate()
                                                                              : table ===
                                                                                  'report_run_deliveries'
                                                                                ? 'EXISTS (SELECT 1 FROM report_runs r WHERE r.tenant_id=report_run_deliveries.tenant_id AND r.id=report_run_deliveries.run_id)'
                                                                                : table ===
                                                                                    'audit_log'
                                                                                  ? actionAuditPredicate()
                                                                                  : 'true'
  const scopeSql = actionScope === 'true' ? '' : ` AND (${actionScope})`
  const assignmentSql = table === 'corrective_actions' ? ` AND (${actionAssigneePredicate()})` : ''
  return `${reset}
CREATE POLICY tenant_isolation ON ${table}
  USING (tenant_id = ${TENANT_ID_SQL}${scopeSql})
  WITH CHECK (tenant_id = ${TENANT_ID_SQL}${scopeSql}${assignmentSql});
`
}

// Tables that have a `tenant_id` column and need RLS enforcement.
// The Better-Auth tables (user, session, account, verification) are global and
// not in this list.
export const TENANT_SCOPED_TABLES = [
  'approval_workflows',
  'approval_requests',
  'approval_stages',
  'approval_decisions',
  'approval_events',
  'approval_financial_sources',
  'approval_workflow_rules',
  'approval_documents',
  'approval_activity',
  'risk_template_families',
  'risk_assessment_versions',
  'risk_templates',
  'risk_assessments',
  'risk_hazards',
  'risk_assessment_signoffs',
  'hospitality_properties',
  'hospitality_buildings',
  'hospitality_floors',
  'hospitality_rooms',
  'qr_targets',
  'compliance_planner_schedule_versions',
  'compliance_planner_items',
  'compliance_planner_records',
  'compliance_planner_evidence',
  'maintenance_issues',
  'maintenance_issue_attachments',
  'hospitality_handovers',
  'hospitality_handover_comments',
  'hospitality_handover_acknowledgements',
  'hospitality_handover_attachments',
  'hospitality_meters',
  'hospitality_meter_tariffs',
  'hospitality_meter_readings',
  'maintenance_work_orders',
  'operational_task_templates',
  'operational_task_schedules',
  'operational_task_occurrences',
  'operational_task_lifecycle_events',
  'manager_signoffs',
  'tenant_module_entitlements',
  'reference_counters',
  'org_units',
  'departments',
  'trades',
  'crews',
  'people',
  'people_assignments',
  'customer_contacts',
  'tenant_users',
  'roles',
  'role_assignments',
  'user_permission_overrides',
  'attachments',
  'attachment_upload_reservations',
  'bulk_import_batches',
  'bulk_import_rows',
  'storage_object_deletion_outbox',
  'form_templates',
  'form_template_versions',
  'form_responses',
  'form_response_steps',
  'form_response_scores',
  'form_response_comments',
  'form_automations',
  'form_response_participants',
  'form_response_checkins',
  'ai_conversations',
  'ai_messages',
  'ai_conversation_shares',
  'incidents',
  'incident_injuries',
  'incident_injury_type_assignments',
  'incident_lost_time_events',
  'training_courses',
  'training_classes',
  'training_class_attendees',
  'training_records',
  'training_record_files',
  'training_certificates',
  'equipment_categories',
  'equipment_types',
  'equipment_items',
  'equipment_location_history',
  'equipment_work_orders',
  'truck_log_entries',
  'vehicle_log_settings',
  'equipment_log_entries',
  'equipment_inspection_types',
  'equipment_inspection_groups',
  'equipment_inspection_criteria',
  'equipment_inspection_records',
  'equipment_inspection_record_attachments',
  'equipment_inspection_record_criteria',
  'equipment_checkouts',
  'equipment_station_settings',
  'equipment_inspection_schedules',
  'equipment_reminders',
  'equipment_maintenance_dispatches',
  'domain_event_outbox',
  'domain_event_effects',
  'ppe_types',
  'ppe_items',
  'ppe_issues',
  'ppe_inspections',
  'ppe_inspection_criteria',
  'ppe_inspection_attachments',
  'ppe_issue_reports',
  'ppe_type_inspection_criteria',
  'ppe_type_criteria_groups',
  'ppe_criteria_banks',
  'ppe_criteria_bank_criteria',
  'ppe_annual_records',
  'documents',
  'document_versions',
  'document_acknowledgments',
  'document_acknowledgment_sessions',
  'document_reviews',
  'document_books',
  'corrective_actions',
  'notifications',
  'notification_preferences',
  'webpush_subscriptions',
  'audit_log',
  'api_keys',
  'api_idempotency_keys',
  'inspection_banks',
  'inspection_bank_criteria',
  'inspection_types',
  'inspection_type_groups',
  'inspection_type_criteria',
  'inspection_records',
  'inspection_record_attachments',
  'inspection_record_criteria',
  'training_skill_authorities',
  'training_skill_types',
  'training_skill_assignments',
  'training_skill_certificates',
  'training_skill_assignment_files',
  'training_assessment_types',
  'training_assessment_type_questions',
  'training_assessments',
  'training_assessment_results',
  'training_course_files',
  'training_extra_fields',
  // Native LMS — curriculum, lessons, enrollments, per-lesson progress
  'training_course_modules',
  'training_lessons',
  'training_enrollments',
  'training_lesson_progress',
  'training_content_items',
  'report_schedules',
  'report_runs',
  'report_run_deliveries',
  'report_definitions',
  'tenant_notification_settings',
  'tenant_notification_policy',
  'tenant_configurations',
  'tenant_configuration_versions',
  'tenant_configuration_property_applicability',
  'tenant_configuration_form_templates',
  'document_book_items',
  'document_types',
  'document_categories',
  'document_management_reviews',
  'document_management_review_documents',
  'kiosk_scans',
  // HazID / JSHA module
  'hazid_hazard_types',
  'hazid_hazards',
  'hazid_hazard_sets',
  'hazid_tasks',
  'hazid_location_tasks',
  'hazid_assessment_types',
  'hazid_assessment_type_ppe',
  'hazid_assessment_type_questions',
  'hazid_assessment_type_apps',
  'hazid_assessments',
  'hazid_assessment_tasks',
  'hazid_assessment_hazards',
  'hazid_assessment_signatures',
  'hazid_assessment_ppe',
  'hazid_assessment_questions',
  'hazid_assessment_photos',
  'hazid_assessment_app_responses',
  // Daily Journals (individual field-safety log)
  'journal_entries',
  'journal_entry_photos',
  'journal_entry_tags',
  'journal_tags',
  'journal_analysis_runs',
  // User-buildable Insights dashboards + saved Cards (query+viz) + per-user pins
  'insight_dashboards',
  'insight_cards',
  'insight_dashboard_pins',
  // Safe Distance tool — pneumatic pressure-test stored-energy standoff
  // calculator (parent record + its pipe segments).
  'safe_distance_records',
  'safe_distance_segments',
  // Incidents — supporting sub-tables
  'incident_attachments',
  'incident_classifications',
  'incident_injury_types',
  'incident_hours_periods',
  'incident_people',
  // Investigation sub-tables (5-step flow)
  'incident_events',
  'incident_contributing_factors',
  'incident_root_cause_whys',
  'incident_preventative_steps',
  // Job-title task tracking
  'job_title_tasks',
  'job_title_task_acknowledgments',
  // People — groups / titles assignments
  'person_groups',
  'person_group_memberships',
  'person_group_role_assignments',
  'person_titles',
  'person_title_assignments',
  // Per-person uploaded files (resumes, certs, ID copies)
  'person_files',
  // Corrective Actions — photos + multi-step complete wizard
  'ca_photos',
  'ca_complete_steps',
  // Email delivery log. tenantId is NULLABLE for platform sends (magic-link,
  // billing etc.); the default tenant_isolation policy correctly hides NULL
  // rows from regular tenant context. The /admin/email-log viewer uses
  // withSuperAdmin to see those.
  'email_log',
  // SMS delivery log. Same nullable-tenantId + withSuperAdmin-viewer pattern as
  // email_log; the /admin/sms-log viewer reads it outside tenant scope.
  'sms_log',
  // Per-user dashboard layout customisations
  'user_dashboard_layouts',
  // Per-role default dashboard layouts
  'role_dashboard_layouts',
  // Per-tenant sidebar navigation customisation (editable in /admin/navigation)
  'tenant_nav_config',
  // Unified compliance engine — obligations + audience + dispatch ledger + status
  'compliance_obligations',
  'compliance_audience',
  'compliance_dispatches',
  'compliance_status',
  // Generic admin-managed data sources — binding substrate for data-bound app
  // elements (lookup, cascading dropdowns, data-table, KPI/chart).
  'data_sources',
  'data_source_rows',
  // External data sync — connector instances + identity crosswalk + run ledger.
  'sync_connections',
  'sync_crosswalk',
  'sync_runs',
  'sync_record_changes',
  // Outbound integrations — per-tenant enablement/config + the export ledger
  // that makes event-driven pushes idempotent and reversible.
  'tenant_integrations',
  'integration_export_log',
  // Unified Flows — human approval gates for ANY subject (forms + native
  // modules); replaces the forms-only form_response_steps gate rows.
  'flow_gates',
  // Tenant-managed email template library (drag-and-drop builder) referenced by
  // the send_email flow action.
  'email_templates',
  // Tenant-managed PDF document template library (paper-size builder) attached by
  // the send_email flow action.
  'pdf_templates',
  // Tenant-defined custom fields for native entities (equipment/ppe/people/
  // locations). Values live on each record's metadata jsonb; this table holds
  // the field definitions.
  'custom_field_definitions',
  // UI walkthroughs (guided tours): per-tenant role/auto-start config + per-user
  // completion. Definitions are code (apps/web/src/lib/walkthroughs/registry.ts).
  'walkthrough_settings',
  'walkthrough_progress',
] as const
