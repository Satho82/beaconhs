import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import { assertCan, type RequestContext } from '@beaconhs/tenant'
import {
  handoverActions,
  handovers,
  hospitalityProperties,
  tenantUsers,
  users,
} from '@beaconhs/db/schema'
import { recordAudit, recordAuditInTransaction } from '@/lib/audit'
import { assertTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { hospitalityPropertyWhere } from './property-access'

export type HandoverFilters = {
  q?: string
  propertyId?: string
  department?: string
  authorId?: string
  shift?: string
  priority?: string
  status?: string
  from?: Date
  to?: Date
  outstanding?: boolean
  page?: number
  perPage?: number
  sort?: 'date' | 'title' | 'status'
  dir?: 'asc' | 'desc'
}

async function gate(ctx: RequestContext, write = false) {
  await assertTenantModuleEntitled(ctx, 'hospitality.properties')
  assertCan(ctx, write ? 'hospitality.manage' : 'hospitality.read')
}

function clean(value: string, label: string, maximum = 4_000) {
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`${label} is required.`)
  if (trimmed.length > maximum) throw new Error(`${label} is too long.`)
  return trimmed
}

export async function listHandovers(ctx: RequestContext, filters: HandoverFilters = {}) {
  await gate(ctx)
  const page = Math.max(1, filters.page ?? 1)
  const perPage = Math.min(100, Math.max(10, filters.perPage ?? 25))
  const q = filters.q?.trim()
  const where = and(
    eq(handovers.tenantId, ctx.tenantId),
    hospitalityPropertyWhere(ctx, handovers.propertyId),
    filters.propertyId ? eq(handovers.propertyId, filters.propertyId) : undefined,
    filters.department ? eq(handovers.department, filters.department) : undefined,
    filters.authorId ? eq(handovers.authorTenantUserId, filters.authorId) : undefined,
    filters.shift ? eq(handovers.shift, filters.shift) : undefined,
    filters.priority ? eq(handovers.priority, filters.priority) : undefined,
    filters.status ? eq(handovers.status, filters.status as 'draft' | 'published' | 'archived') : undefined,
    filters.from ? gte(handovers.handoverAt, filters.from) : undefined,
    filters.to ? lte(handovers.handoverAt, filters.to) : undefined,
    q
      ? or(
          ilike(handovers.title, `%${q}%`),
          ilike(handovers.notes, `%${q}%`),
          ilike(handovers.department, `%${q}%`),
          ilike(handovers.shift, `%${q}%`),
        )
      : undefined,
    filters.outstanding
      ? sql`exists (select 1 from ${handoverActions} a where a.tenant_id = ${ctx.tenantId} and a.handover_id = ${handovers.id} and a.status in ('open', 'in_progress'))`
      : undefined,
  )
  return ctx.db(async (tx) => {
    const [total] = await tx.select({ value: count() }).from(handovers).where(where)
    const rows = await tx
      .select({
        handover: handovers,
        propertyName: hospitalityProperties.name,
        authorName: tenantUsers.displayName,
        authorEmail: users.email,
        openActions: sql<number>`count(${handoverActions.id}) filter (where ${handoverActions.status} in ('open', 'in_progress'))`,
      })
      .from(handovers)
      .innerJoin(
        hospitalityProperties,
        and(
          eq(hospitalityProperties.tenantId, handovers.tenantId),
          eq(hospitalityProperties.id, handovers.propertyId),
          isNull(hospitalityProperties.deletedAt),
        ),
      )
      .innerJoin(
        tenantUsers,
        and(eq(tenantUsers.tenantId, handovers.tenantId), eq(tenantUsers.id, handovers.authorTenantUserId)),
      )
      .innerJoin(users, eq(users.id, tenantUsers.userId))
      .leftJoin(
        handoverActions,
        and(eq(handoverActions.tenantId, handovers.tenantId), eq(handoverActions.handoverId, handovers.id)),
      )
      .where(where)
      .groupBy(handovers.id, hospitalityProperties.name, tenantUsers.displayName, users.email)
      .orderBy(
        (filters.dir ?? 'desc') === 'asc'
          ? filters.sort === 'title'
            ? asc(handovers.title)
            : filters.sort === 'status'
              ? asc(handovers.status)
              : asc(handovers.handoverAt)
          : filters.sort === 'title'
            ? desc(handovers.title)
            : filters.sort === 'status'
              ? desc(handovers.status)
              : desc(handovers.handoverAt),
      )
      .limit(perPage)
      .offset((page - 1) * perPage)
    return { rows, total: total?.value ?? 0, page, perPage }
  })
}

export async function handoverKpis(ctx: RequestContext, filters: Pick<HandoverFilters, 'propertyId' | 'from' | 'to'> = {}) {
  await gate(ctx)
  const where = and(
    eq(handovers.tenantId, ctx.tenantId),
    hospitalityPropertyWhere(ctx, handovers.propertyId),
    filters.propertyId ? eq(handovers.propertyId, filters.propertyId) : undefined,
    filters.from ? gte(handovers.handoverAt, filters.from) : undefined,
    filters.to ? lte(handovers.handoverAt, filters.to) : undefined,
  )
  const [row] = await ctx.db((tx) =>
    tx
      .select({
        total: count(),
        published: sql<number>`count(*) filter (where ${handovers.status} = 'published')`,
        draft: sql<number>`count(*) filter (where ${handovers.status} = 'draft')`,
        actionRequired: sql<number>`count(*) filter (where exists (select 1 from ${handoverActions} a where a.tenant_id = ${ctx.tenantId} and a.handover_id = ${handovers.id} and a.status in ('open', 'in_progress')))`,
      })
      .from(handovers)
      .where(where),
  )
  return row ?? { total: 0, published: 0, draft: 0, actionRequired: 0 }
}

export async function createHandover(
  ctx: RequestContext,
  input: { propertyId: string; title: string; department?: string; shift: string; handoverAt: Date; notes?: string; priority?: string },
) {
  await gate(ctx, true)
  if (!ctx.membership?.id) throw new Error('An active tenant membership is required.')
  const [property] = await ctx.db((tx) =>
    tx.select({ id: hospitalityProperties.id }).from(hospitalityProperties).where(and(eq(hospitalityProperties.tenantId, ctx.tenantId), eq(hospitalityProperties.id, input.propertyId), hospitalityPropertyWhere(ctx, hospitalityProperties.id), isNull(hospitalityProperties.deletedAt))).limit(1),
  )
  if (!property) throw new Error('The selected property is unavailable.')
  const [row] = await ctx.db((tx) =>
    tx.insert(handovers).values({ tenantId: ctx.tenantId, propertyId: property.id, title: clean(input.title, 'Title', 200), department: input.department?.trim() || null, shift: clean(input.shift, 'Shift', 80), handoverAt: input.handoverAt, notes: input.notes?.trim() ?? '', priority: input.priority?.trim() || 'normal', authorTenantUserId: ctx.membership!.id }).returning(),
  )
  if (!row) throw new Error('Handover creation failed.')
  await recordAudit(ctx, { entityType: 'handover', entityId: row.id, action: 'create', summary: `Created handover ${row.title}` })
  return row
}

export async function publishHandover(ctx: RequestContext, handoverId: string) {
  await gate(ctx, true)
  const [row] = await ctx.db((tx) => tx.update(handovers).set({ status: 'published', publishedAt: new Date() }).where(and(eq(handovers.tenantId, ctx.tenantId), eq(handovers.id, handoverId), hospitalityPropertyWhere(ctx, handovers.propertyId))).returning())
  if (!row) throw new Error('Handover not found.')
  await recordAudit(ctx, { entityType: 'handover', entityId: row.id, action: 'publish', summary: `Published handover ${row.title}` })
  return row
}
