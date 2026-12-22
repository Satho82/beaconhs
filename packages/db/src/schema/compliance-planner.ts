import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { id, timestamps } from './_helpers'
import { tenants } from './core'
import { hospitalityProperties } from './hospitality'
import { complianceObligations } from './compliance'
import { attachments } from './attachments'

/**
 * Property planner configuration belongs to a canonical compliance obligation.
 * Completed periods are immutable records rather than a derived current status.
 */
export const compliancePlannerItems = pgTable(
  'compliance_planner_items',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').notNull(),
    obligationId: uuid('obligation_id').notNull(),
    firstDueOn: date('first_due_on').notNull(),
    frequency: text('frequency').notNull(),
    responsible: text('responsible'),
    evidencePolicy: text('evidence_policy').default('either').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => ({
    tenantIdId: uniqueIndex('compliance_planner_items_tenant_id_id_ux').on(t.tenantId, t.id),
    tenantIdIdProperty: uniqueIndex('compliance_planner_items_scope_ux').on(
      t.tenantId,
      t.id,
      t.propertyId,
    ),
    obligation: uniqueIndex('compliance_planner_items_obligation_ux').on(
      t.tenantId,
      t.obligationId,
    ),
    property: index('compliance_planner_items_property_idx').on(t.tenantId, t.propertyId),
    propertyFk: foreignKey({
      columns: [t.tenantId, t.propertyId],
      foreignColumns: [hospitalityProperties.tenantId, hospitalityProperties.id],
      name: 'compliance_planner_items_property_fk',
    }),
    obligationFk: foreignKey({
      columns: [t.tenantId, t.obligationId],
      foreignColumns: [complianceObligations.tenantId, complianceObligations.id],
      name: 'compliance_planner_items_obligation_fk',
    }),
    frequencyCheck: check(
      'compliance_planner_items_frequency_ck',
      sql`${t.frequency} IN ('weekly','monthly','quarterly','six_monthly','yearly')`,
    ),
    evidenceCheck: check(
      'compliance_planner_items_evidence_ck',
      sql`${t.evidencePolicy} IN ('signed','document','either','both')`,
    ),
  }),
)

export const compliancePlannerRecords = pgTable(
  'compliance_planner_records',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').notNull(),
    propertyId: uuid('property_id').notNull(),
    dueOn: date('due_on').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }).defaultNow().notNull(),
    actorName: text('actor_name').notNull(),
    actorUserId: text('actor_user_id'),
    notes: text('notes'),
    signed: boolean('signed').default(false).notNull(),
    ...timestamps,
  },
  (t) => ({
    tenantIdId: uniqueIndex('compliance_planner_records_tenant_id_id_ux').on(t.tenantId, t.id),
    tenantIdIdProperty: uniqueIndex('compliance_planner_records_scope_ux').on(
      t.tenantId,
      t.id,
      t.propertyId,
    ),
    occurrence: uniqueIndex('compliance_planner_records_occurrence_ux').on(
      t.tenantId,
      t.itemId,
      t.dueOn,
    ),
    itemFk: foreignKey({
      columns: [t.tenantId, t.itemId, t.propertyId],
      foreignColumns: [
        compliancePlannerItems.tenantId,
        compliancePlannerItems.id,
        compliancePlannerItems.propertyId,
      ],
      name: 'compliance_planner_records_item_fk',
    }),
  }),
)

export const compliancePlannerEvidence = pgTable(
  'compliance_planner_evidence',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    recordId: uuid('record_id').notNull(),
    propertyId: uuid('property_id').notNull(),
    attachmentId: uuid('attachment_id').notNull(),
    ...timestamps,
  },
  (t) => ({
    unique: uniqueIndex('compliance_planner_evidence_ux').on(
      t.tenantId,
      t.recordId,
      t.attachmentId,
    ),
    attachment: index('compliance_planner_evidence_attachment_idx').on(t.tenantId, t.attachmentId),
    recordFk: foreignKey({
      columns: [t.tenantId, t.recordId, t.propertyId],
      foreignColumns: [
        compliancePlannerRecords.tenantId,
        compliancePlannerRecords.id,
        compliancePlannerRecords.propertyId,
      ],
      name: 'compliance_planner_evidence_record_fk',
    }),
    attachmentFk: foreignKey({
      columns: [t.tenantId, t.attachmentId],
      foreignColumns: [attachments.tenantId, attachments.id],
      name: 'compliance_planner_evidence_attachment_fk',
    }),
  }),
)

/** Historical schedule versions prevent edits from rewriting earlier periods. */
export const compliancePlannerScheduleVersions = pgTable(
  'compliance_planner_schedule_versions',
  {
    id: id(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').notNull(),
    propertyId: uuid('property_id').notNull(),
    firstDueOn: date('first_due_on').notNull(),
    untilOn: date('until_on'),
    frequency: text('frequency').notNull(),
    ...timestamps,
  },
  (t) => ({
    itemStart: uniqueIndex('compliance_planner_schedule_versions_start_ux').on(
      t.tenantId,
      t.itemId,
      t.firstDueOn,
    ),
    itemFk: foreignKey({
      columns: [t.tenantId, t.itemId, t.propertyId],
      foreignColumns: [
        compliancePlannerItems.tenantId,
        compliancePlannerItems.id,
        compliancePlannerItems.propertyId,
      ],
      name: 'compliance_planner_schedule_versions_item_fk',
    }),
    frequencyCheck: check(
      'compliance_planner_schedule_versions_frequency_ck',
      sql`${t.frequency} IN ('weekly','monthly','quarterly','six_monthly','yearly')`,
    ),
    rangeCheck: check(
      'compliance_planner_schedule_versions_range_ck',
      sql`${t.untilOn} IS NULL OR ${t.untilOn} >= ${t.firstDueOn}`,
    ),
  }),
)
