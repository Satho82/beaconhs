'use server'

import { and, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import {
  attachments,
  complianceObligations,
  compliancePlannerEvidence,
  compliancePlannerItems,
  compliancePlannerRecords,
  compliancePlannerScheduleVersions,
  hospitalityProperties,
  users,
} from '@beaconhs/db/schema'
import {
  materializeObligation,
  plannerVersionDueDates,
  type PlannerFrequency,
} from '@beaconhs/compliance'
import { assertCan, type RequestContext } from '@beaconhs/tenant'
import type { Database } from '@beaconhs/db'
import { requireRequestContext } from '@/lib/auth'
import { assertTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { assertCanAccessProperty } from '@/lib/hospitality/property-access'
import { assertCanUseEvidenceAttachments } from '@/lib/attachment-evidence-access'
import { recordAuditInTransaction } from '@/lib/audit'

const frequencies = ['weekly', 'monthly', 'quarterly', 'six_monthly', 'yearly'] as const
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T00:00:00.000Z')
    return (
      Number.isFinite(d.getTime()) &&
      d.toISOString().slice(0, 10) === v &&
      d.getUTCFullYear() >= 1900 &&
      d.getUTCFullYear() < 9998
    )
  })
const itemSchema = z.object({
  propertyId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  responsible: z.string().trim().max(200),
  instructions: z.string().trim().max(4000),
  firstDueOn: date,
  frequency: z.enum(frequencies),
  evidencePolicy: z.enum(['signed', 'document', 'either', 'both']),
})
const get = (form: FormData, key: string) => String(form.get(key) ?? '')
const refresh = () => {
  revalidatePath('/compliance/planner')
  revalidatePath('/compliance')
}

async function createItemInTransaction(
  tx: Database,
  ctx: RequestContext,
  input: z.infer<typeof itemSchema>,
) {
  const [property] = await tx
    .select({ id: hospitalityProperties.id })
    .from(hospitalityProperties)
    .where(
      and(
        eq(hospitalityProperties.tenantId, ctx.tenantId),
        eq(hospitalityProperties.id, input.propertyId),
        isNull(hospitalityProperties.deletedAt),
      ),
    )
    .limit(1)
    .for('key share')
  if (!property) throw new Error('Hotel not found')
  const [obligation] = await tx
    .insert(complianceObligations)
    .values({
      tenantId: ctx.tenantId,
      sourceModule: 'property_check',
      subjectKind: 'per_record',
      title: input.title,
      notes: input.instructions || null,
      status: 'active',
      targetRef: { propertyId: input.propertyId },
      recurrence: { kind: 'event' },
      recurrenceKind: 'event',
      createdByTenantUserId: ctx.membership?.id ?? null,
    })
    .returning()
  if (!obligation) throw new Error('Could not create compliance item')
  const [item] = await tx
    .insert(compliancePlannerItems)
    .values({
      tenantId: ctx.tenantId,
      propertyId: input.propertyId,
      obligationId: obligation.id,
      firstDueOn: input.firstDueOn,
      frequency: input.frequency,
      responsible: input.responsible || null,
      evidencePolicy: input.evidencePolicy,
    })
    .returning()
  if (!item) throw new Error('Could not create compliance item')
  await tx.insert(compliancePlannerScheduleVersions).values({
    tenantId: ctx.tenantId,
    itemId: item.id,
    propertyId: input.propertyId,
    firstDueOn: input.firstDueOn,
    frequency: input.frequency,
  })
  await materializeObligation(tx, ctx.tenantId, obligation)
  await recordAuditInTransaction(tx, ctx, {
    entityType: 'compliance_obligation',
    entityId: obligation.id,
    action: 'create',
    summary: `Created compliance planner item ${input.title}`,
    after: {
      propertyId: input.propertyId,
      frequency: input.frequency,
      firstDueOn: input.firstDueOn,
    },
  })
}

export async function createPlannerItem(form: FormData) {
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.planner.manage')
  const input = itemSchema.parse(
    Object.fromEntries(
      [
        'propertyId',
        'title',
        'responsible',
        'instructions',
        'firstDueOn',
        'frequency',
        'evidencePolicy',
      ].map((key) => [key, get(form, key)]),
    ),
  )
  assertCanAccessProperty(ctx, input.propertyId)
  await ctx.db((tx) => createItemInTransaction(tx, ctx, input))
  refresh()
}

export async function archivePlannerItem(form: FormData) {
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.planner.manage')
  const itemId = z.string().uuid().parse(get(form, 'itemId'))
  await ctx.db(async (tx) => {
    const [item] = await tx
      .select()
      .from(compliancePlannerItems)
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.id, itemId),
        ),
      )
      .limit(1)
      .for('update')
    if (!item) throw new Error('Compliance item not found')
    assertCanAccessProperty(ctx, item.propertyId)
    if (item.archivedAt) return
    await tx
      .update(compliancePlannerItems)
      .set({ archivedAt: new Date() })
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.id, itemId),
        ),
      )
    const [obligation] = await tx
      .update(complianceObligations)
      .set({ status: 'archived' })
      .where(
        and(
          eq(complianceObligations.tenantId, ctx.tenantId),
          eq(complianceObligations.id, item.obligationId),
        ),
      )
      .returning()
    if (!obligation) throw new Error('Compliance item not found')
    await materializeObligation(tx, ctx.tenantId, obligation)
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'compliance_obligation',
      entityId: obligation.id,
      action: 'archive',
      summary: `Archived compliance planner item ${obligation.title}`,
    })
  })
  refresh()
}

export async function completePlannerCheck(input: {
  itemId: string
  dueOn: string
  signed: boolean
  notes: string
  attachmentIds: string[]
}) {
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.planner.complete')
  const data = z
    .object({
      itemId: z.string().uuid(),
      dueOn: date,
      signed: z.boolean(),
      notes: z.string().trim().max(4000),
      attachmentIds: z.array(z.string().uuid()).max(20),
    })
    .strict()
    .parse(input)
  const ids = [...new Set(data.attachmentIds)]
  await assertCanUseEvidenceAttachments(ctx, ids)
  await ctx.db(async (tx) => {
    const [item] = await tx
      .select()
      .from(compliancePlannerItems)
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.id, data.itemId),
          isNull(compliancePlannerItems.archivedAt),
        ),
      )
      .limit(1)
      .for('update')
    if (!item) throw new Error('Compliance item not found')
    assertCanAccessProperty(ctx, item.propertyId)
    const versions = await tx
      .select()
      .from(compliancePlannerScheduleVersions)
      .where(
        and(
          eq(compliancePlannerScheduleVersions.tenantId, ctx.tenantId),
          eq(compliancePlannerScheduleVersions.itemId, item.id),
        ),
      )
    if (
      !plannerVersionDueDates(
        versions.map((v) => ({
          firstDueOn: v.firstDueOn,
          untilOn: v.untilOn,
          frequency: v.frequency as PlannerFrequency,
        })),
        Number(data.dueOn.slice(0, 4)),
      ).includes(data.dueOn)
    )
      throw new Error('This is not a scheduled check')
    if ((item.evidencePolicy === 'signed' || item.evidencePolicy === 'both') && !data.signed)
      throw new Error('A signature is required')
    if ((item.evidencePolicy === 'document' || item.evidencePolicy === 'both') && ids.length === 0)
      throw new Error('A document is required')
    if (item.evidencePolicy === 'either' && !data.signed && ids.length === 0)
      throw new Error('Sign the check or attach evidence')
    const files = ids.length
      ? await tx
          .select({ id: attachments.id, kind: attachments.kind })
          .from(attachments)
          .where(and(eq(attachments.tenantId, ctx.tenantId), inArray(attachments.id, ids)))
          .for('share')
      : []
    if (files.length !== ids.length || files.some((f) => !['image', 'document'].includes(f.kind)))
      throw new Error('Invalid evidence')
    const [obligation] = await tx
      .select()
      .from(complianceObligations)
      .where(
        and(
          eq(complianceObligations.tenantId, ctx.tenantId),
          eq(complianceObligations.id, item.obligationId),
        ),
      )
      .limit(1)
    if (
      !obligation ||
      obligation.status !== 'active' ||
      obligation.targetRef.propertyId !== item.propertyId
    )
      throw new Error('Compliance item not found')
    const [actor] =
      ctx.membership?.displayName || ctx.apiKey
        ? []
        : await tx
            .select({ name: users.name, email: users.email })
            .from(users)
            .where(eq(users.id, ctx.userId))
            .limit(1)
    const actorName = ctx.membership?.displayName || ctx.apiKey?.name || actor?.name || actor?.email
    if (!actorName) throw new Error('Could not identify the person completing this check')
    const [record] = await tx
      .insert(compliancePlannerRecords)
      .values({
        tenantId: ctx.tenantId,
        itemId: item.id,
        propertyId: item.propertyId,
        dueOn: data.dueOn,
        actorName,
        actorUserId: ctx.userId,
        notes: data.notes || null,
        signed: data.signed,
      })
      .returning()
    if (!record) throw new Error('Could not complete check')
    if (ids.length)
      await tx.insert(compliancePlannerEvidence).values(
        ids.map((attachmentId) => ({
          tenantId: ctx.tenantId,
          recordId: record.id,
          propertyId: item.propertyId,
          attachmentId,
        })),
      )
    await materializeObligation(tx, ctx.tenantId, obligation)
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'compliance_obligation',
      entityId: obligation.id,
      action: 'update',
      summary: `Completed check ${obligation.title}`,
      after: { dueOn: data.dueOn, signed: data.signed, evidenceCount: ids.length },
    })
  })
  refresh()
}

export async function updatePlannerItem(form: FormData) {
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.planner.manage')
  const itemId = z.string().uuid().parse(get(form, 'itemId'))
  const input = itemSchema.parse(
    Object.fromEntries(
      [
        'propertyId',
        'title',
        'responsible',
        'instructions',
        'firstDueOn',
        'frequency',
        'evidencePolicy',
      ].map((key) => [key, get(form, key)]),
    ),
  )
  assertCanAccessProperty(ctx, input.propertyId)
  await ctx.db(async (tx) => {
    const [item] = await tx
      .select()
      .from(compliancePlannerItems)
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.id, itemId),
          isNull(compliancePlannerItems.archivedAt),
        ),
      )
      .limit(1)
      .for('update')
    if (!item || item.propertyId !== input.propertyId) throw new Error('Compliance item not found')
    const [property] = await tx
      .select({ timezone: hospitalityProperties.timezone })
      .from(hospitalityProperties)
      .where(
        and(
          eq(hospitalityProperties.tenantId, ctx.tenantId),
          eq(hospitalityProperties.id, item.propertyId),
          isNull(hospitalityProperties.deletedAt),
        ),
      )
      .limit(1)
    if (!property) throw new Error('Hotel not found')
    const [obligation] = await tx
      .select()
      .from(complianceObligations)
      .where(
        and(
          eq(complianceObligations.tenantId, ctx.tenantId),
          eq(complianceObligations.id, item.obligationId),
        ),
      )
      .limit(1)
      .for('update')
    if (
      !obligation ||
      obligation.status !== 'active' ||
      obligation.targetRef.propertyId !== item.propertyId
    )
      throw new Error('Compliance item not found')
    const versions = await tx
      .select()
      .from(compliancePlannerScheduleVersions)
      .where(
        and(
          eq(compliancePlannerScheduleVersions.tenantId, ctx.tenantId),
          eq(compliancePlannerScheduleVersions.itemId, itemId),
        ),
      )
      .for('update')
    const active = versions.find((v) => v.untilOn === null)
    if (!active) throw new Error('The current schedule is unavailable')
    if (active.frequency !== input.frequency || active.firstDueOn !== input.firstDueOn) {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: property.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())
      const existing = await tx
        .select({ dueOn: compliancePlannerRecords.dueOn })
        .from(compliancePlannerRecords)
        .where(
          and(
            eq(compliancePlannerRecords.tenantId, ctx.tenantId),
            eq(compliancePlannerRecords.itemId, itemId),
          ),
        )
      if (existing.some((r) => r.dueOn >= input.firstDueOn))
        throw new Error('Choose a start date after all recorded checks')
      if (active.firstDueOn > today && existing.length === 0) {
        if (input.firstDueOn <= today)
          throw new Error('Choose a future start date for the new frequency')
        await tx
          .update(compliancePlannerScheduleVersions)
          .set({ firstDueOn: input.firstDueOn, frequency: input.frequency })
          .where(
            and(
              eq(compliancePlannerScheduleVersions.tenantId, ctx.tenantId),
              eq(compliancePlannerScheduleVersions.id, active.id),
            ),
          )
      } else {
        if (input.firstDueOn <= today || input.firstDueOn <= active.firstDueOn)
          throw new Error('Choose a future start date for the new frequency')
        const previousDay = new Date(input.firstDueOn + 'T00:00:00.000Z')
        previousDay.setUTCDate(previousDay.getUTCDate() - 1)
        await tx
          .update(compliancePlannerScheduleVersions)
          .set({ untilOn: previousDay.toISOString().slice(0, 10) })
          .where(
            and(
              eq(compliancePlannerScheduleVersions.tenantId, ctx.tenantId),
              eq(compliancePlannerScheduleVersions.id, active.id),
            ),
          )
        await tx.insert(compliancePlannerScheduleVersions).values({
          tenantId: ctx.tenantId,
          itemId,
          propertyId: item.propertyId,
          firstDueOn: input.firstDueOn,
          frequency: input.frequency,
        })
      }
    }
    await tx
      .update(compliancePlannerItems)
      .set({
        firstDueOn: input.firstDueOn,
        frequency: input.frequency,
        responsible: input.responsible || null,
        evidencePolicy: input.evidencePolicy,
      })
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.id, itemId),
        ),
      )
    const [updated] = await tx
      .update(complianceObligations)
      .set({ title: input.title, notes: input.instructions || null })
      .where(
        and(
          eq(complianceObligations.tenantId, ctx.tenantId),
          eq(complianceObligations.id, obligation.id),
        ),
      )
      .returning()
    if (!updated) throw new Error('Compliance item not found')
    await materializeObligation(tx, ctx.tenantId, updated)
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'compliance_obligation',
      entityId: obligation.id,
      action: 'update',
      summary: `Updated compliance planner item ${input.title}`,
      before: {
        title: obligation.title,
        frequency: item.frequency,
        firstDueOn: item.firstDueOn,
        responsible: item.responsible,
        evidencePolicy: item.evidencePolicy,
      },
      after: {
        title: input.title,
        frequency: input.frequency,
        firstDueOn: input.firstDueOn,
        responsible: input.responsible,
        evidencePolicy: input.evidencePolicy,
      },
    })
  })
  refresh()
}

export async function importPlannerItems(propertyId: string, rows: unknown[]) {
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.planner.manage')
  const property = z.string().uuid().parse(propertyId)
  assertCanAccessProperty(ctx, property)
  const parsed = z
    .array(itemSchema.omit({ propertyId: true }))
    .min(1)
    .max(200)
    .parse(rows)
  const names = parsed.map((row) => row.title.toLocaleLowerCase())
  if (new Set(names).size !== names.length)
    throw new Error('The file contains duplicate check names')
  await ctx.db(async (tx) => {
    const existing = await tx
      .select({ title: complianceObligations.title })
      .from(compliancePlannerItems)
      .innerJoin(
        complianceObligations,
        and(
          eq(complianceObligations.tenantId, compliancePlannerItems.tenantId),
          eq(complianceObligations.id, compliancePlannerItems.obligationId),
        ),
      )
      .where(
        and(
          eq(compliancePlannerItems.tenantId, ctx.tenantId),
          eq(compliancePlannerItems.propertyId, property),
          isNull(compliancePlannerItems.archivedAt),
        ),
      )
    const existingNames = new Set(existing.map((row) => row.title.toLocaleLowerCase()))
    if (names.some((name) => existingNames.has(name)))
      throw new Error(
        'At least one check already exists for this hotel. Review the file before importing.',
      )
    for (const row of parsed)
      await createItemInTransaction(tx, ctx, { ...row, propertyId: property })
  })
  refresh()
}
