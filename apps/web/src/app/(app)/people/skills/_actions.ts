'use server'

import { and, eq, isNull, sql } from 'drizzle-orm'
import {
  people,
  trainingSkillAssignments,
  trainingSkillTypes,
  trainingExtraFields,
} from '@beaconhs/db/schema'
import { assertNotImpersonating } from '@beaconhs/tenant'
import { materializeEvidenceTargetsObligations } from '@beaconhs/compliance'
import { revalidatePath } from 'next/cache'
import { requireRequestContext } from '@/lib/auth'
import { assertCanManageModule } from '@/lib/module-admin/guard'
import { recordAuditInTransaction } from '@/lib/audit'
import {
  requireUuidInput,
  requiredDateInput,
  optionalDateInput,
  requireEnumInput,
} from '@/lib/mutation-input'
import type { PeopleFormState } from '../_components/action-form'

export async function assignPersonSkill(
  _: PeopleFormState,
  data: FormData,
): Promise<PeopleFormState> {
  const ctx = await requireRequestContext()
  assertCanManageModule(ctx, 'training')
  assertNotImpersonating(ctx, 'assign skill')
  let personId: string, skillTypeId: string, grantedOn: string, expiresOn: string | null
  try {
    personId = requireUuidInput(data.get('personId'), 'Person')
    skillTypeId = requireUuidInput(data.get('skillTypeId'), 'Skill')
    grantedOn = requiredDateInput(data.get('grantedOn'), 'Granted date')
    expiresOn = optionalDateInput(data.get('expiresOn'), 'Expiry date')
    if (expiresOn && expiresOn < grantedOn)
      throw new Error('Expiry must not precede the granted date.')
  } catch (error) {
    return { error: (error as Error).message }
  }
  const result = await ctx.db(async (tx) => {
    const [person] = await tx
      .select({ id: people.id })
      .from(people)
      .where(
        and(
          eq(people.tenantId, ctx.tenantId),
          eq(people.id, personId),
          eq(people.status, 'active'),
          isNull(people.deletedAt),
        ),
      )
      .for('update')
    if (!person) return { error: 'Choose an active person in your current scope.' }
    const [type] = await tx
      .select({ id: trainingSkillTypes.id })
      .from(trainingSkillTypes)
      .where(
        and(eq(trainingSkillTypes.tenantId, ctx.tenantId), eq(trainingSkillTypes.id, skillTypeId)),
      )
    if (!type) return { error: 'Skill type is unavailable.' }
    const [existing] = await tx
      .select({ id: trainingSkillAssignments.id })
      .from(trainingSkillAssignments)
      .where(
        and(
          eq(trainingSkillAssignments.tenantId, ctx.tenantId),
          eq(trainingSkillAssignments.personId, personId),
          eq(trainingSkillAssignments.skillTypeId, skillTypeId),
          eq(trainingSkillAssignments.grantedOn, grantedOn),
          isNull(trainingSkillAssignments.deletedAt),
        ),
      )
      .limit(1)
    if (existing)
      return {
        error: 'This person already has that skill for the granted date. Open the existing record.',
      }
    const [record] = await tx
      .insert(trainingSkillAssignments)
      .values({
        tenantId: ctx.tenantId,
        personId,
        skillTypeId,
        grantedOn,
        expiresOn,
        grantedByTenantUserId: ctx.membership?.id ?? null,
      })
      .returning({ id: trainingSkillAssignments.id })
    await materializeEvidenceTargetsObligations(tx, ctx.tenantId, [
      { sourceModule: 'cert_requirement', targetRef: { skillTypeId } },
    ])
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'training_skill',
      entityId: record!.id,
      action: 'create',
      summary: 'Assigned skill to person',
      after: { personId, skillTypeId, grantedOn, expiresOn },
    })
    return { saved: true }
  })
  revalidatePath('/people/skills')
  revalidatePath('/training/skills')
  revalidatePath(`/people/${personId}`)
  return result
}

export async function recordCompetencyAssessment(
  _: PeopleFormState,
  data: FormData,
): Promise<PeopleFormState> {
  const ctx = await requireRequestContext()
  assertCanManageModule(ctx, 'training')
  assertNotImpersonating(ctx, 'verify competency')
  let assignmentId: string, assessedOn: string, level: string
  try {
    assignmentId = requireUuidInput(data.get('assignmentId'), 'Skill assignment')
    assessedOn = requiredDateInput(data.get('assessedOn'), 'Assessment date')
    level = requireEnumInput(
      data.get('level'),
      ['Awareness', 'Supervised', 'Competent', 'Expert'] as const,
      'Competency level',
    )
  } catch (error) {
    return { error: (error as Error).message }
  }
  const result = await ctx.db(async (tx) => {
    const [record] = await tx
      .select()
      .from(trainingSkillAssignments)
      .where(
        and(
          eq(trainingSkillAssignments.tenantId, ctx.tenantId),
          eq(trainingSkillAssignments.id, assignmentId),
          isNull(trainingSkillAssignments.deletedAt),
        ),
      )
      .for('update')
    if (!record?.personId || !record.skillTypeId)
      return { error: 'Only an active, assigned skill can be assessed.' }
    const [today] = await tx
      .select({ date: sql<string>`current_date::text` })
      .from(trainingSkillAssignments)
      .where(eq(trainingSkillAssignments.id, assignmentId))
    if (assessedOn > today!.date) return { error: 'Assessment date cannot be in the future.' }
    // Use Training's existing per-assignment additional fields. They are ordinary
    // editable assessment data; authoritative verifier attribution stays in audit.
    for (const [fieldKey, fieldValue] of [
      ['Competency level', level],
      ['Assessment date', assessedOn],
    ]) {
      const [existing] = await tx
        .select({ id: trainingExtraFields.id })
        .from(trainingExtraFields)
        .where(
          and(
            eq(trainingExtraFields.tenantId, ctx.tenantId),
            eq(trainingExtraFields.skillAssignmentId, assignmentId),
            sql`lower(${trainingExtraFields.fieldKey}) = lower(${fieldKey})`,
          ),
        )
      if (existing)
        await tx
          .update(trainingExtraFields)
          .set({ fieldValue })
          .where(eq(trainingExtraFields.id, existing.id))
      else
        await tx.insert(trainingExtraFields).values({
          tenantId: ctx.tenantId,
          skillAssignmentId: assignmentId,
          fieldKey: fieldKey!,
          fieldValue,
        })
    }
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'training_skill',
      entityId: assignmentId,
      action: 'update',
      summary: `Manager verified competency assessment: ${level}`,
      metadata: { event: 'people.competency.assessed', verifierUserId: ctx.userId },
      after: {
        level,
        assessedOn,
        personId: record.personId,
        skillTypeId: record.skillTypeId,
        grantedOn: record.grantedOn,
        expiresOn: record.expiresOn,
        evidenceAttachmentId: record.evidenceAttachmentId,
      },
    })
    return { saved: true }
  })
  revalidatePath('/people/skills')
  revalidatePath(`/training/skills/${assignmentId}`)
  return result
}
