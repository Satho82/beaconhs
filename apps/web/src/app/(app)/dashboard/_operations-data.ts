import { and, asc, count, eq, gte, ilike, inArray, isNull, notInArray, or, sql } from 'drizzle-orm'
import { correctiveActionPropertySql } from '@beaconhs/db'
import {
  complianceObligations,
  complianceStatus,
  correctiveActions,
  hospitalityHandovers,
  riskAssessments,
} from '@beaconhs/db/schema'
import type { RequestContext } from '@beaconhs/tenant'
import { productionList } from '@/lib/approvals/production'
import { needsHandoverAcknowledgement } from '@/lib/hospitality/handover'
import { applyActiveHospitalityPropertyScope } from '@/lib/hospitality/property-context'
import type { ModuleKey } from '@/lib/module-entitlements/catalogue'
import { moduleScopeWhere } from '@/lib/visibility'
import { riskLifecycleStatus } from '@/lib/risk-lifecycle'
import { resolveComplianceLink } from '../compliance/_resolve-link'
import { activeActionStatuses } from '../corrective-actions/_active-statuses'

export type WorkItem = {
  id: string
  title: string
  source: 'Action plans' | 'Approvals' | 'Handover' | 'Compliance' | 'Training' | 'Risk'
  propertyId: string | null
  priority: string | null
  dueOn: string | null
  status: string
  href: string
}

type Scope = {
  activePropertyId: string | null
  propertyIds: string[]
  today: string
  q: string
  limit: number
  offset: number
}

function actionUrgency(today: string) {
  return sql`case when ${correctiveActions.dueOn} < ${today} then 0
    when ${correctiveActions.severity} = 'critical' then 1
    when ${correctiveActions.severity} = 'high' then 2 else 3 end`
}

export async function loadActions(
  ctx: RequestContext,
  scope: Scope,
  queues: boolean,
  deadlines: boolean,
) {
  const a = correctiveActions
  const property = sql<
    string | null
  >`nullif((${sql.raw(correctiveActionPropertySql('corrective_actions'))}), '')`
  return ctx.db(async (tx) => {
    await applyActiveHospitalityPropertyScope(ctx, tx, scope.activePropertyId)
    const visible = await moduleScopeWhere(ctx, tx, {
      prefix: 'ca',
      ownerCols: [a.ownerTenantUserId],
      siteCol: a.siteOrgUnitId,
    })
    const where = and(
      eq(a.tenantId, ctx.tenantId),
      isNull(a.deletedAt),
      eq(a.isDraft, false),
      visible,
      or(isNull(property), inArray(property, scope.propertyIds)),
    )
    const open = inArray(a.status, activeActionStatuses)
    const fields = {
      id: a.id,
      title: a.title,
      propertyId: property,
      priority: a.severity,
      dueOn: a.dueOn,
      status: a.status,
    }
    const toItem = (row: {
      id: string
      title: string
      propertyId: string | null
      priority: string
      dueOn: string | null
      status: string
    }): WorkItem => ({ ...row, source: 'Action plans', href: '/corrective-actions/' + row.id })
    const assigned = and(
      where,
      open,
      ctx.membership ? eq(a.ownerTenantUserId, ctx.membership.id) : sql`false`,
      scope.q
        ? or(ilike(a.title, '%' + scope.q + '%'), ilike(a.reference, '%' + scope.q + '%'))
        : undefined,
    )
    const [groups, assignments, upcoming, personalCount] = await Promise.all([
      tx
        .select({
          propertyId: property,
          open: sql<number>`count(*) filter (where ${open})`.mapWith(Number),
          overdue:
            sql<number>`count(*) filter (where ${open} and ${a.dueOn} < ${scope.today})`.mapWith(
              Number,
            ),
          closed: sql<number>`count(*) filter (where ${a.status} = 'closed')`.mapWith(Number),
        })
        .from(a)
        .where(where)
        .groupBy(property),
      queues
        ? tx
            .select(fields)
            .from(a)
            .where(assigned)
            .orderBy(actionUrgency(scope.today), asc(a.dueOn), asc(a.id))
            .limit(scope.limit)
            .offset(scope.offset)
        : [],
      deadlines
        ? tx
            .select(fields)
            .from(a)
            .where(and(where, open, gte(a.dueOn, scope.today)))
            .orderBy(asc(a.dueOn), asc(a.id))
            .limit(6)
        : [],
      queues ? tx.select({ value: count() }).from(a).where(assigned) : [],
    ])
    return {
      groups,
      assignments: assignments.map(toItem),
      upcoming: upcoming.map(toItem),
      total: personalCount[0]?.value ?? 0,
    }
  })
}

export async function loadAwaitingApprovals(ctx: RequestContext, scope: Scope, queues: boolean) {
  const data = await productionList(ctx, {
    view: 'awaiting',
    q: queues ? scope.q : '',
    status: 'pending',
    propertyId: scope.activePropertyId ?? '',
    page: scope.offset / scope.limit + 1,
    perPage: queues ? scope.limit : 0,
    groupByProperty: true,
  })
  return {
    total: data.total,
    groups: data.propertyTotals.map((row) => ({
      propertyId: String(row.property_id),
      pending: Number(row.total),
    })),
    assignments: data.rows.map((row): WorkItem => ({
      id: String(row.id),
      title: String(row.title),
      propertyId: String(row.property_id),
      source: 'Approvals',
      priority: null,
      dueOn: null,
      status: 'pending',
      href: '/approvals/requests/' + String(row.id),
    })),
  }
}

export async function loadHandoverWork(ctx: RequestContext, scope: Scope, queues: boolean) {
  const h = hospitalityHandovers
  return ctx.db(async (tx) => {
    const where = and(
      eq(h.tenantId, ctx.tenantId),
      inArray(h.propertyId, scope.activePropertyId ? [scope.activePropertyId] : scope.propertyIds),
    )
    const pending = needsHandoverAcknowledgement(tx, ctx.tenantId, ctx.membership!.id)
    const queue = and(
      where,
      pending,
      scope.q ? ilike(h.department, '%' + scope.q + '%') : undefined,
    )
    const [groups, rows, total] = await Promise.all([
      tx
        .select({
          propertyId: h.propertyId,
          pending: sql<number>`count(*) filter (where ${pending})`.mapWith(Number),
          recent:
            sql<number>`count(*) filter (where ${h.occurredAt} >= now() - interval '7 days')`.mapWith(
              Number,
            ),
        })
        .from(h)
        .where(where)
        .groupBy(h.propertyId),
      queues
        ? tx
            .select({
              id: h.id,
              title: h.department,
              propertyId: h.propertyId,
              priority: h.priority,
            })
            .from(h)
            .where(queue)
            .orderBy(
              sql`case ${h.priority} when 'urgent' then 0 when 'important' then 1 else 2 end`,
              sql`${h.occurredAt} desc`,
              asc(h.id),
            )
            .limit(scope.limit)
            .offset(scope.offset)
        : [],
      queues ? tx.select({ value: count() }).from(h).where(queue) : [],
    ])
    return {
      groups,
      total: total[0]?.value ?? 0,
      assignments: rows.map((row): WorkItem => ({
        ...row,
        source: 'Handover',
        dueOn: null,
        status: 'needs acknowledgement',
        href: '/hospitality/handover?view=history&entry=' + row.id,
      })),
    }
  })
}

export async function loadPersonalCompliance(
  ctx: RequestContext,
  scope: Scope,
  modules: ReadonlySet<ModuleKey>,
) {
  const c = complianceStatus
  const o = complianceObligations
  const property = sql<string | null>`${o.targetRef}->>'propertyId'`
  const kinds: (typeof o.$inferSelect)['sourceModule'][] = []
  if (modules.has('core.training')) kinds.push('training', 'cert_requirement')
  if (modules.has('core.risk')) kinds.push('hazard_assessment')
  if (modules.has('core.inspections')) kinds.push('inspection')
  if (modules.has('core.diary-tasks')) kinds.push('journal')
  if (!kinds.length || !ctx.personId) return null
  return ctx.db(async (tx) => {
    await applyActiveHospitalityPropertyScope(ctx, tx, scope.activePropertyId)
    const base = and(
      eq(c.tenantId, ctx.tenantId),
      eq(c.personId, ctx.personId!),
      eq(o.status, 'active'),
      isNull(o.deletedAt),
      inArray(c.status, ['pending', 'in_progress', 'expiring', 'overdue']),
      inArray(o.sourceModule, kinds),
      or(isNull(property), inArray(property, scope.propertyIds)),
      or(
        isNull(c.periodStart),
        sql`${c.periodStart} <= ${scope.today} and ${c.periodEnd} >= ${scope.today}`,
      ),
    )
    const join = and(eq(o.tenantId, c.tenantId), eq(o.id, c.obligationId))
    const fields = {
      id: c.id,
      obligationId: o.id,
      title: o.title,
      propertyId: property,
      dueOn: c.dueOn,
      status: c.status,
      kind: o.sourceModule,
      target: o.targetRef,
    }
    const queue = and(base, scope.q ? ilike(o.title, '%' + scope.q + '%') : undefined)
    const [rows, upcoming, total] = await Promise.all([
      tx
        .select(fields)
        .from(c)
        .innerJoin(o, join)
        .where(queue)
        .orderBy(asc(c.dueOn), asc(c.id))
        .limit(scope.limit)
        .offset(scope.offset),
      scope.offset === 0
        ? tx
            .select(fields)
            .from(c)
            .innerJoin(o, join)
            .where(and(base, gte(c.dueOn, scope.today)))
            .orderBy(asc(c.dueOn), asc(c.id))
            .limit(6)
        : [],
      tx.select({ value: count() }).from(c).innerJoin(o, join).where(queue),
    ])
    const item = ({
      id,
      title,
      propertyId,
      dueOn,
      kind,
      status,
      target,
      obligationId,
    }: (typeof rows)[number]): WorkItem => ({
      id,
      title,
      propertyId,
      dueOn,
      status,
      priority: null,
      source: kind === 'training' || kind === 'cert_requirement' ? 'Training' : 'Compliance',
      href:
        resolveComplianceLink(kind, target, { personId: ctx.personId!, obligationId })?.href ??
        '/compliance/mine',
    })
    return {
      assignments: rows.map(item),
      upcoming: upcoming.map(item),
      total: total[0]?.value ?? 0,
    }
  })
}

export async function loadRiskReviews(ctx: RequestContext, scope: Scope) {
  const r = riskAssessments
  return ctx.db(async (tx) => {
    const where = and(
      eq(r.tenantId, ctx.tenantId),
      inArray(r.propertyId, scope.activePropertyId ? [scope.activePropertyId] : scope.propertyIds),
      isNull(r.deletedAt),
      notInArray(r.status, ['draft', 'retired']),
    )
    const fields = {
      id: r.id,
      title: r.title,
      propertyId: r.propertyId,
      dueOn: r.nextReviewDate,
      reminderLeadDays: r.reminderLeadDays,
      storedStatus: r.status,
    }
    const [due, upcoming] = await Promise.all([
      tx
        .select(fields)
        .from(r)
        .where(and(where, sql`${r.nextReviewDate} <= ${scope.today}::date + ${r.reminderLeadDays}`))
        .orderBy(asc(r.nextReviewDate), asc(r.id))
        .limit(6),
      tx
        .select(fields)
        .from(r)
        .where(and(where, gte(r.nextReviewDate, scope.today)))
        .orderBy(asc(r.nextReviewDate), asc(r.id))
        .limit(6),
    ])
    const toItem = (row: (typeof due)[number]): WorkItem => ({
      id: row.id,
      title: row.title,
      propertyId: row.propertyId,
      dueOn: row.dueOn,
      source: 'Risk',
      priority: null,
      status: riskLifecycleStatus({
        storedStatus: row.storedStatus,
        nextReviewDate: row.dueOn,
        reminderLeadDays: row.reminderLeadDays,
        now: new Date(scope.today),
      }),
      href: '/hospitality/risk/assessments/' + row.id,
    })
    return { due: due.map(toItem), upcoming: upcoming.map(toItem) }
  })
}
