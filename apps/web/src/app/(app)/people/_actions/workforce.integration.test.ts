import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { createClient } from '@beaconhs/db'
import {
  auditLog,
  departments,
  hospitalityProperties,
  orgUnits,
  people,
  peopleAssignments,
  tenants,
  users,
  tenantUsers,
  trainingSkillAuthorities,
  trainingSkillTypes,
  trainingSkillAssignments,
  trainingExtraFields,
} from '@beaconhs/db/schema'
import { makeTenantContext, type RequestContext } from '@beaconhs/tenant'
import { workforceFilters } from '../_lib/directory-filters'
import { accountVisibilityWhere } from '../accounts/_visibility'
import { addPropertyAssignment, endPropertyAssignment, saveWorkforceDetails } from './assignments'
import { assignPersonSkill, recordCompetencyAssessment } from '../skills/_actions'

const auth = vi.hoisted(() => ({ ctx: null as RequestContext | null }))
vi.mock('@/lib/auth', () => ({ requireRequestContext: async () => auth.ctx }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const enabled = process.env.UVANOO_PEOPLE_WORKFLOWS_INTEGRATION === '1'
describe.skipIf(!enabled)('People workflows on disposable PostgreSQL with real runtime RLS', () => {
  let admin: ReturnType<typeof createClient>, runtime: ReturnType<typeof createClient>
  const [
    tenantA,
    tenantB,
    propA,
    propB,
    propForeign,
    siteA,
    siteB,
    siteForeign,
    personA,
    personB,
    personForeign,
    dept,
    authority,
    skill,
  ] = Array.from({ length: 14 }, () => randomUUID()) as string[]
  const actor = randomUUID()
  const accountIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const context = (
    properties?: string[],
    permissions = ['admin.org.manage', 'training.course.manage'],
  ) =>
    makeTenantContext(runtime.db, {
      tenantId: tenantA!,
      userId: actor,
      isSuperAdmin: false,
      timezone: 'UTC',
      locale: 'en',
      defaultLocale: 'en',
      enabledLocales: ['en'],
      localeOverride: null,
      membership: null,
      personId: null,
      permissions: new Set(permissions),
      scopes: properties ? [{ type: 'properties', propertyIds: properties }] : [{ type: 'tenant' }],
    })
  const form = (values: Record<string, string>) => {
    const data = new FormData()
    for (const [key, value] of Object.entries(values)) data.set(key, value)
    return data
  }
  beforeAll(async () => {
    const url = new URL(process.env.PEOPLE_PROVENANCE_TEST_DATABASE_URL ?? '')
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55449' ||
      url.pathname !== '/beaconhs_test' ||
      url.username !== 'postgres'
    )
      throw new Error('Dedicated People disposable database required')
    admin = createClient({ url: url.toString(), max: 1 })
    url.username = url.password = 'beaconhs_app'
    if (process.env.PEOPLE_TEST_APP_PASSWORD) url.password = process.env.PEOPLE_TEST_APP_PASSWORD
    runtime = createClient({ url: url.toString(), max: 2 })
    await admin.db.insert(tenants).values([
      { id: tenantA!, slug: `people-${tenantA}`, name: 'People fixture A' },
      { id: tenantB!, slug: `people-${tenantB}`, name: 'People fixture B' },
    ])
    await admin.db
      .insert(users)
      .values({ id: actor, email: `${actor}@example.invalid`, name: 'People test manager' })
    await admin.db.insert(users).values(
      accountIds.map((id) => ({
        id,
        email: `${id}@example.invalid`,
        name: 'Account visibility fixture',
      })),
    )
    await admin.db.insert(tenantUsers).values(
      accountIds.map((userId, index) => ({
        tenantId: index === 2 ? tenantB! : tenantA!,
        userId,
        status: 'active' as const,
      })),
    )
    await admin.db.insert(departments).values({ id: dept!, tenantId: tenantA!, name: 'Operations' })
    await admin.db.insert(hospitalityProperties).values([
      { id: propA!, tenantId: tenantA!, name: 'A', code: 'A', timezone: 'UTC' },
      { id: propB!, tenantId: tenantA!, name: 'B', code: 'B', timezone: 'UTC' },
      { id: propForeign!, tenantId: tenantB!, name: 'Foreign', code: 'F', timezone: 'UTC' },
    ])
    await admin.db.insert(orgUnits).values([
      {
        id: siteA!,
        tenantId: tenantA!,
        level: 'site',
        name: 'Site A',
        metadata: { hospitalityPropertyId: propA },
      },
      {
        id: siteB!,
        tenantId: tenantA!,
        level: 'site',
        name: 'Site B',
        metadata: { hospitalityPropertyId: propB },
      },
      {
        id: siteForeign!,
        tenantId: tenantB!,
        level: 'site',
        name: 'Foreign site',
        metadata: { hospitalityPropertyId: propForeign },
      },
    ])
    await admin.db.insert(people).values([
      {
        id: personA!,
        tenantId: tenantA!,
        firstName: 'Staff',
        lastName: 'A',
        departmentId: dept!,
        userId: accountIds[0],
      },
      {
        id: personB!,
        tenantId: tenantA!,
        firstName: 'Hidden',
        lastName: 'B',
        userId: accountIds[1],
      },
      {
        id: personForeign!,
        tenantId: tenantB!,
        firstName: 'Foreign',
        lastName: 'Person',
        userId: accountIds[2],
      },
    ])
    await admin.db.insert(peopleAssignments).values([
      { tenantId: tenantA!, personId: personA!, orgUnitId: siteA!, validFrom: '2020-01-01' },
      { tenantId: tenantA!, personId: personB!, orgUnitId: siteB!, validFrom: '2020-01-01' },
      {
        tenantId: tenantB!,
        personId: personForeign!,
        orgUnitId: siteForeign!,
        validFrom: '2020-01-01',
      },
    ])
    await admin.db
      .insert(trainingSkillAuthorities)
      .values({ id: authority!, tenantId: tenantA!, name: 'Internal authority' })
    await admin.db
      .insert(trainingSkillTypes)
      .values({ id: skill!, tenantId: tenantA!, authorityId: authority!, name: 'First aid' })
  }, 30000)
  afterAll(async () => {
    if (admin) {
      await admin.db.delete(tenants).where(eq(tenants.id, tenantA!))
      await admin.db.delete(tenants).where(eq(tenants.id, tenantB!))
      await admin.db.delete(users).where(eq(users.id, actor))
      for (const id of accountIds) await admin.db.delete(users).where(eq(users.id, id))
      await admin.sql.end()
    }
    await runtime?.sql.end()
  })
  it('restricts account reads to the tenant and positive current property provenance', async () => {
    const visible = (ctx: RequestContext) =>
      ctx.db(async (tx) =>
        (
          await tx
            .select({ userId: tenantUsers.userId })
            .from(tenantUsers)
            .where(accountVisibilityWhere(ctx, tx))
        )
          .map((row) => row.userId)
          .sort(),
      )
    expect(await visible(context([propA!]))).toEqual([accountIds[0]])
    expect(await visible(context([propB!]))).toEqual([accountIds[1]])
    expect(await visible(context([]))).toEqual([])
    expect(await visible(context([propForeign!]))).toEqual([])
    expect(await visible(context())).toEqual([accountIds[0], accountIds[1], accountIds[3]].sort())
    // A guessed membership must pass the same predicate as the directory.
    const [hidden] = await admin.db
      .select()
      .from(tenantUsers)
      .where(eq(tenantUsers.userId, accountIds[1]!))
    const scoped = context([propA!])
    expect(
      await scoped.db((tx) =>
        tx
          .select()
          .from(tenantUsers)
          .where(and(accountVisibilityWhere(scoped, tx), eq(tenantUsers.id, hidden!.id))),
      ),
    ).toEqual([])
  })
  it('edits contractor details, preserves metadata, and denies restricted/cross-property/cross-tenant writes', async () => {
    auth.ctx = context([propA!])
    const data = form({
      personId: personA!,
      employmentType: 'contractor',
      company: 'Test Electrical',
      serviceCategory: 'Electrical',
    })
    expect(await saveWorkforceDetails({}, data)).toEqual({ saved: true })
    data.set('serviceCategory', 'Custom')
    data.set('customServiceCategory', '  Electrical safety inspection  ')
    expect(await saveWorkforceDetails({}, data)).toEqual({ saved: true })
    const [saved] = await auth.ctx.db((tx) =>
      tx.select({ metadata: people.metadata }).from(people).where(eq(people.id, personA!)),
    )
    expect(saved?.metadata).toMatchObject({
      employmentType: 'contractor',
      company: 'Test Electrical',
      serviceCategory: 'Electrical safety inspection',
    })
    data.set('customServiceCategory', '   ')
    expect((await saveWorkforceDetails({}, data)).error).toContain('Custom service category')
    data.set('customServiceCategory', 'Electrical safety inspection')
    for (const personId of [personB!, personForeign!])
      expect(
        (
          await saveWorkforceDetails(
            {},
            form({ ...(Object.fromEntries(data.entries()) as Record<string, string>), personId }),
          )
        ).error,
      ).toContain('scope')
    auth.ctx = context([propA!], [])
    await expect(saveWorkforceDetails({}, data)).rejects.toThrow('Forbidden')
  })
  it('adds a second property, rejects duplicate overlap and records end-date history', async () => {
    auth.ctx = context([propA!])
    const data = form({ personId: personA!, orgUnitId: siteB!, validFrom: '2020-01-01' })
    expect((await addPropertyAssignment({}, data)).error).toContain('scope')
    auth.ctx = context([propA!, propB!])
    expect(await addPropertyAssignment({}, data)).toEqual({ saved: true })
    expect((await addPropertyAssignment({}, data)).error).toContain('overlapping')
    const [assignment] = await auth.ctx.db((tx) =>
      tx
        .select()
        .from(peopleAssignments)
        .where(
          and(eq(peopleAssignments.personId, personA!), eq(peopleAssignments.orgUnitId, siteB!)),
        ),
    )
    expect(
      await endPropertyAssignment(
        {},
        form({ personId: personA!, assignmentId: assignment!.id, validTo: '2099-01-01' }),
      ),
    ).toEqual({ saved: true })
    const audits = await auth.ctx.db((tx) =>
      tx.select().from(auditLog).where(eq(auditLog.entityId, personA!)),
    )
    expect(audits.some((row) => row.summary === 'Added property assignment')).toBe(true)
    expect(audits.some((row) => row.summary === 'Updated property assignment end date')).toBe(true)
    expect(
      await addPropertyAssignment(
        {},
        form({ personId: personA!, orgUnitId: siteB!, validFrom: '2099-01-02' }),
      ),
    ).toEqual({ saved: true })
    expect(
      (
        await endPropertyAssignment(
          {},
          form({ personId: personA!, assignmentId: assignment!.id, validTo: '2099-01-02' }),
        )
      ).error,
    ).toContain('overlap')
  })
  it('shares exact directory and export property/kind predicates under RLS', async () => {
    auth.ctx = context([propA!])
    const matching = await auth.ctx.db((tx) =>
      tx
        .select({ id: people.id })
        .from(people)
        .where(
          and(
            ...workforceFilters({
              property: propA,
              kind: 'contractor',
              company: 'Test Electrical',
            }),
          ),
        ),
    )
    expect(matching.map((row) => row.id)).toEqual([personA])
    expect(
      await auth.ctx.db((tx) =>
        tx
          .select({ id: people.id })
          .from(people)
          .where(and(...workforceFilters({ property: propForeign }))),
      ),
    ).toEqual([])
    expect(
      await auth.ctx.db((tx) =>
        tx
          .select({ id: people.id })
          .from(people)
          .where(and(...workforceFilters({ department: 'invalid' }))),
      ),
    ).toEqual([])
    expect(
      await auth.ctx.db((tx) =>
        tx
          .select({ id: people.id })
          .from(people)
          .where(and(...workforceFilters({ property: 'invalid' }))),
      ),
    ).toEqual([])
  })
  it('assigns skills, rejects duplicates/hidden targets, and records manager assessment identity atomically', async () => {
    auth.ctx = context([propA!])
    const data = form({ personId: personA!, skillTypeId: skill!, grantedOn: '2020-01-01' })
    expect(await assignPersonSkill({}, data)).toEqual({ saved: true })
    expect((await assignPersonSkill({}, data)).error).toContain('already')
    expect(
      (
        await assignPersonSkill(
          {},
          form({ personId: personForeign!, skillTypeId: skill!, grantedOn: '2020-01-01' }),
        )
      ).error,
    ).toContain('scope')
    const [assignment] = await auth.ctx.db((tx) =>
      tx
        .select()
        .from(trainingSkillAssignments)
        .where(eq(trainingSkillAssignments.personId, personA!)),
    )
    expect(
      await recordCompetencyAssessment(
        {},
        form({ assignmentId: assignment!.id, level: 'Competent', assessedOn: '2020-01-02' }),
      ),
    ).toEqual({ saved: true })
    expect(
      (
        await recordCompetencyAssessment(
          {},
          form({ assignmentId: assignment!.id, level: 'Competent', assessedOn: '2999-01-01' }),
        )
      ).error,
    ).toContain('future')
    const fields = await auth.ctx.db((tx) =>
      tx
        .select()
        .from(trainingExtraFields)
        .where(eq(trainingExtraFields.skillAssignmentId, assignment!.id)),
    )
    expect(fields.map((field) => field.fieldValue).sort()).toEqual(['2020-01-02', 'Competent'])
    const logs = await auth.ctx.db((tx) =>
      tx.select().from(auditLog).where(eq(auditLog.entityId, assignment!.id)),
    )
    expect(
      logs.find((row) => row.metadata.event === 'people.competency.assessed')?.actorUserId,
    ).toBe(actor)
    auth.ctx = context([propA!], ['admin.org.manage'])
    await expect(
      recordCompetencyAssessment(
        {},
        form({ assignmentId: assignment!.id, level: 'Expert', assessedOn: '2020-01-02' }),
      ),
    ).rejects.toThrow('Forbidden')
  })
  it('does not bypass the existing RLS boundary to create an unassigned person in property scope', async () => {
    auth.ctx = context([propA!])
    await expect(
      auth.ctx.db((tx) =>
        tx
          .insert(people)
          .values({ tenantId: tenantA!, firstName: 'Unassigned', lastName: 'Denied' })
          .returning(),
      ),
    ).rejects.toThrow()
  })
})
