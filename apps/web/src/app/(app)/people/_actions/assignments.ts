'use server'

import { revalidatePath } from 'next/cache'
import { and, eq, ne, isNull, sql } from 'drizzle-orm'
import { people, peopleAssignments, orgUnits, hospitalityProperties } from '@beaconhs/db/schema'
import { assertNotImpersonating } from '@beaconhs/tenant'
import { requireRequestContext } from '@/lib/auth'
import { assertCanManageModule } from '@/lib/module-admin/guard'
import { recordAuditInTransaction } from '@/lib/audit'
import { requiredDateInput, requireUuidInput } from '@/lib/mutation-input'
import { getPersonSyncOrigin } from '@/lib/people-sync'
import { parsePropertyAssignment, parseWorkforceDetails } from '../_lib/workforce-input'
import type { PeopleFormState } from '../_components/action-form'

function refresh(personId: string) {
  revalidatePath(`/people/${personId}`)
  revalidatePath('/people')
  revalidatePath('/people/org-chart')
}

export async function saveWorkforceDetails(
  _: PeopleFormState,
  data: FormData,
): Promise<PeopleFormState> {
  const ctx = await requireRequestContext()
  assertCanManageModule(ctx, 'people')
  assertNotImpersonating(ctx, 'edit workforce details')
  let id: string
  let details: ReturnType<typeof parseWorkforceDetails>
  try {
    id = requireUuidInput(data.get('personId'), 'Person')
    details = parseWorkforceDetails(data)
  } catch (error) {
    return { error: (error as Error).message }
  }
  const result = await ctx.db(async (tx) => {
    const [person] = await tx
      .select()
      .from(people)
      .where(and(eq(people.tenantId, ctx.tenantId), eq(people.id, id), isNull(people.deletedAt)))
      .for('update')
    if (!person) return { error: 'Person is unavailable in your current scope.' }
    if (await getPersonSyncOrigin(tx, id))
      return { error: 'Update this person in the source system.' }
    await tx
      .update(people)
      .set({ metadata: { ...person.metadata, ...details } })
      .where(eq(people.id, id))
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'person',
      entityId: id,
      action: 'update',
      summary: 'Updated employment and contractor details',
      before: {
        employmentType: person.metadata.employmentType,
        company: person.metadata.company,
        serviceCategory: person.metadata.serviceCategory,
      },
      after: details,
    })
    return { saved: true }
  })
  refresh(id)
  return result
}

export async function addPropertyAssignment(
  _: PeopleFormState,
  data: FormData,
): Promise<PeopleFormState> {
  const ctx = await requireRequestContext()
  assertCanManageModule(ctx, 'people')
  assertNotImpersonating(ctx, 'assign property')
  let input: ReturnType<typeof parsePropertyAssignment>
  try {
    input = parsePropertyAssignment(data)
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
          eq(people.id, input.personId),
          isNull(people.deletedAt),
        ),
      )
      .for('update')
    if (!person) return { error: 'Person is unavailable in your current scope.' }
    if (await getPersonSyncOrigin(tx, person.id))
      return { error: 'Update assignments in the source system.' }
    const [site] = await tx
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .innerJoin(
        hospitalityProperties,
        and(
          eq(hospitalityProperties.tenantId, orgUnits.tenantId),
          sql`${hospitalityProperties.id}::text = ${orgUnits.metadata}->>'hospitalityPropertyId'`,
        ),
      )
      .where(
        and(
          eq(orgUnits.tenantId, ctx.tenantId),
          eq(orgUnits.id, input.orgUnitId),
          isNull(orgUnits.deletedAt),
          isNull(hospitalityProperties.deletedAt),
        ),
      )
    if (!site) return { error: 'Property site is unavailable in your current scope.' }
    const [overlap] = await tx
      .select({ id: peopleAssignments.id })
      .from(peopleAssignments)
      .where(
        and(
          eq(peopleAssignments.tenantId, ctx.tenantId),
          eq(peopleAssignments.personId, input.personId),
          eq(peopleAssignments.orgUnitId, input.orgUnitId),
          sql`daterange(${peopleAssignments.validFrom}, ${peopleAssignments.validTo}, '[]') && daterange(${input.validFrom}::date, ${input.validTo}::date, '[]')`,
        ),
      )
      .limit(1)
    if (overlap) return { error: 'This person already has an overlapping assignment to that site.' }
    const [created] = await tx
      .insert(peopleAssignments)
      .values({ ...input, tenantId: ctx.tenantId })
      .returning({ id: peopleAssignments.id })
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'person',
      entityId: input.personId,
      action: 'update',
      summary: 'Added property assignment',
      after: { ...input, assignmentId: created!.id },
    })
    return { saved: true }
  })
  refresh(input.personId)
  return result
}

export async function endPropertyAssignment(
  _: PeopleFormState,
  data: FormData,
): Promise<PeopleFormState> {
  const ctx = await requireRequestContext()
  assertCanManageModule(ctx, 'people')
  assertNotImpersonating(ctx, 'end property assignment')
  let personId: string, assignmentId: string, validTo: string
  try {
    personId = requireUuidInput(data.get('personId'), 'Person')
    assignmentId = requireUuidInput(data.get('assignmentId'), 'Assignment')
    validTo = requiredDateInput(data.get('validTo'), 'End date')
  } catch (error) {
    return { error: (error as Error).message }
  }
  const result = await ctx.db(async (tx) => {
    const [person] = await tx
      .select({ id: people.id })
      .from(people)
      .where(
        and(eq(people.tenantId, ctx.tenantId), eq(people.id, personId), isNull(people.deletedAt)),
      )
      .for('update')
    if (!person) return { error: 'Person is unavailable in your current scope.' }
    if (await getPersonSyncOrigin(tx, person.id))
      return { error: 'Update assignments in the source system.' }
    const [assignment] = await tx
      .select()
      .from(peopleAssignments)
      .where(
        and(
          eq(peopleAssignments.id, assignmentId),
          eq(peopleAssignments.tenantId, ctx.tenantId),
          eq(peopleAssignments.personId, personId),
        ),
      )
      .for('update')
    if (!assignment) return { error: 'Assignment is unavailable in your current scope.' }
    if (validTo < assignment.validFrom)
      return { error: 'End date must not precede the start date.' }
    const [overlap] = await tx
      .select({ id: peopleAssignments.id })
      .from(peopleAssignments)
      .where(
        and(
          eq(peopleAssignments.tenantId, ctx.tenantId),
          eq(peopleAssignments.personId, personId),
          eq(peopleAssignments.orgUnitId, assignment.orgUnitId),
          ne(peopleAssignments.id, assignmentId),
          sql`daterange(${peopleAssignments.validFrom}, ${peopleAssignments.validTo}, '[]') && daterange(${assignment.validFrom}::date, ${validTo}::date, '[]')`,
        ),
      )
      .limit(1)
    if (overlap)
      return { error: 'This end date would overlap another assignment to the same site.' }
    await tx
      .update(peopleAssignments)
      .set({ validTo })
      .where(eq(peopleAssignments.id, assignmentId))
    await recordAuditInTransaction(tx, ctx, {
      entityType: 'person',
      entityId: personId,
      action: 'update',
      summary: 'Updated property assignment end date',
      before: { assignmentId, validTo: assignment.validTo },
      after: { assignmentId, validTo },
    })
    return { saved: true }
  })
  refresh(personId)
  return result
}
