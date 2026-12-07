import { Suspense, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileClock,
  MessageSquare,
  Plus,
} from 'lucide-react'
import { Button, Select } from '@beaconhs/ui'
import { actionPropertyScope, can } from '@beaconhs/tenant'
import { getTranslations } from 'next-intl/server'
import { PageContainer } from '@/components/page-layout'
import { HospitalityPropertySwitcher } from '@/components/hospitality-property-switcher'
import { Pagination } from '@/components/pagination'
import { getSessionUser, requireRequestContext } from '@/lib/auth'
import { loadEnabledModuleKeys } from '@/lib/module-entitlements/server'
import { resolveHospitalityPropertyContext } from '@/lib/hospitality/property-context'
import { canStartFinancialRequest } from '@/lib/approvals/production'
import { parseListParams, pickString } from '@/lib/list-params'
import { getGeneratedValueTranslations } from '@/i18n/generated.server'
import { buildGreeting } from './_dashboard-header'
import { OperationsCustomise } from './_operations-customise'
import { openDashboardProperty } from './_operations-actions'
import { readOperationsPreferences } from './_operations-preferences'
import { widgetPreferences, widgets, type WidgetId } from './_operations-widgets'
import {
  loadActions,
  loadAwaitingApprovals,
  loadHandoverWork,
  loadPersonalCompliance,
  loadRiskReviews,
  type WorkItem,
} from './_operations-data'

export const dynamic = 'force-dynamic'
export async function generateMetadata() {
  const label = await getGeneratedValueTranslations()
  return { title: label('Operations Command Centre') }
}

type Search = Record<string, string | string[] | undefined>
const actionHref = '/corrective-actions?status=active'
const overdueHref = actionHref + '&due=overdue&sort=due_on&dir=asc'
const handoverHref = '/hospitality/handover?view=history&acknowledgement=pending'
const textLink = 'text-sm font-medium underline underline-offset-4'
const muted = 'text-sm text-slate-600 dark:text-slate-300'
const control =
  'min-w-0 rounded-md border border-slate-300 bg-transparent px-2 py-1.5 text-sm dark:border-slate-600'

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams
  if (search.view === 'analytics') {
    const { AnalyticsDashboard } = await import('./_analytics-dashboard')
    return <AnalyticsDashboard />
  }

  const ctx = await requireRequestContext()
  const t = await getTranslations('Dashboard')
  const label = await getGeneratedValueTranslations()
  const [modules, context, saved, account] = await Promise.all([
    loadEnabledModuleKeys(ctx),
    resolveHospitalityPropertyContext(ctx),
    readOperationsPreferences(ctx),
    ctx.membership ? null : getSessionUser(),
  ])
  const now = new Date()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: ctx.timezone }).format(now)
  const date = new Intl.DateTimeFormat(ctx.locale, {
    dateStyle: 'full',
    timeZone: ctx.timezone,
  }).format(now)
  const greeting = buildGreeting(
    now,
    ctx.timezone,
    ctx.membership?.displayName ?? account?.name ?? null,
    {
      morning: t('goodMorning'),
      afternoon: t('goodAfternoon'),
      evening: t('goodEvening'),
    },
  )
  const canAuthor = actionPropertyScope(ctx).mode !== 'property' || !!context.activePropertyId
  const actionsAccess =
    modules.has('core.action-plans') &&
    (can(ctx, 'ca.read.all') || can(ctx, 'ca.read.site') || can(ctx, 'ca.read.self'))
  const handoverAccess =
    modules.has('core.handover') && can(ctx, 'hospitality.read') && !!ctx.membership
  const approvalSession =
    modules.has('approvals') && !!ctx.membership && !ctx.impersonation && !ctx.apiKey
  const approvalsAccess = approvalSession && can(ctx, 'approvals.read')
  const riskAccess =
    modules.has('core.risk') && can(ctx, 'hospitality.read') && context.properties.length > 0
  const complianceAccess =
    modules.has('hospitality.compliance') &&
    !!ctx.personId &&
    (['core.risk', 'core.inspections', 'core.diary-tasks', 'core.training'] as const).some((key) =>
      modules.has(key),
    )
  const quick = [
    modules.has('core.handover') &&
      can(ctx, 'hospitality.manage') &&
      !!ctx.membership &&
      canAuthor &&
      context.properties.length > 0 && { title: 'New handover', href: '/hospitality/handover' },
    modules.has('core.incidents') &&
      can(ctx, 'incidents.create') && { title: 'Report incident', href: '/incidents/new' },
    modules.has('core.action-plans') &&
      can(ctx, 'ca.create') &&
      canAuthor && { title: 'Create action', href: '/corrective-actions/new' },
  ].filter((item) => item !== false)
  const canSubmit = approvalSession && can(ctx, 'approvals.submit')
  const sources = [
    actionsAccess && { id: 'actions', name: 'Action plans' },
    approvalsAccess && { id: 'approvals', name: 'Approvals' },
    handoverAccess && { id: 'handover', name: 'Handover' },
    complianceAccess && { id: 'compliance', name: 'Compliance and training' },
  ].filter((item) => item !== false)
  const available: WidgetId[] = []
  if (sources.length) available.push('actions')
  if (context.properties.length && (actionsAccess || handoverAccess || approvalsAccess))
    available.push('properties')
  if (actionsAccess || complianceAccess || riskAccess) available.push('deadlines')
  if (quick.length || canSubmit) available.push('shortcuts')
  if (complianceAccess || riskAccess) available.push('compliance')
  if (complianceAccess && modules.has('core.training')) available.push('training')
  if (handoverAccess) available.push('handover')
  if (approvalsAccess) available.push('approvals')

  const preferences = widgetPreferences(saved)
  const visible = preferences.filter((item) => item.enabled && available.includes(item.id))
  const enabled = new Set(visible.map((item) => item.id))
  const expanded = search.view === 'work' && sources.length > 0
  const source = sources.find((item) => item.id === search.source) ?? sources[0]
  const listing = parseListParams(search, {
    sort: 'priority',
    dir: 'asc',
    perPage: 20,
    allowedSorts: ['priority'] as const,
  })
  const page = expanded ? listing.page : 1
  const limit = expanded ? 20 : 6
  const scope = {
    ...context,
    propertyIds: context.properties.map((property) => property.id),
    today,
    q: expanded ? (listing.q?.slice(0, 120) ?? '') : '',
    limit,
    offset: (page - 1) * limit,
  }
  const inQueue = (id: string) => (expanded ? source?.id === id : enabled.has('actions'))
  const result = Promise.allSettled([
    actionsAccess
      ? loadActions(ctx, scope, inQueue('actions'), enabled.has('deadlines') && !expanded)
      : null,
    approvalsAccess ? loadAwaitingApprovals(ctx, scope, inQueue('approvals')) : null,
    handoverAccess ? loadHandoverWork(ctx, scope, inQueue('handover')) : null,
    complianceAccess &&
    (inQueue('compliance') ||
      (!expanded &&
        ['deadlines', 'compliance', 'training'].some((id) => enabled.has(id as WidgetId))))
      ? loadPersonalCompliance(ctx, scope, modules)
      : null,
    canSubmit && enabled.has('shortcuts') && !expanded
      ? canStartFinancialRequest(ctx, context.activePropertyId)
      : false,
    riskAccess && !expanded && (enabled.has('compliance') || enabled.has('deadlines'))
      ? loadRiskReviews(ctx, scope)
      : null,
  ] as const)

  return (
    <PageContainer>
      <div className="space-y-5">
        <header className="uv-surface flex flex-wrap items-start justify-between gap-4 border-l-4 border-l-[rgb(var(--color-accent))] p-4 sm:p-6">
          <div className="min-w-0 space-y-2">
            <p className={muted}>{label('Operations Command Centre')}</p>
            <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
              {greeting}
            </h1>
            <p className={muted}>
              <time dateTime={today}>{date}</time>
            </p>
            {context.properties.length > 0 ? (
              <HospitalityPropertySwitcher {...context} />
            ) : (
              <p className={muted}>{label('Organisation workspace')}</p>
            )}
          </div>
          <div className="flex min-w-0 flex-wrap items-start gap-3">
            {ctx.membership && !ctx.impersonation && available.length > 0 && (
              <OperationsCustomise initial={preferences} available={available} />
            )}
            <Link href="/dashboard?view=analytics" className={`${textLink} py-2`}>
              {label('Analytics dashboard')}
            </Link>
          </div>
        </header>
        <Suspense
          fallback={
            <p className="uv-surface p-5 text-sm" role="status">
              {label('Loading operational activity…')}
            </p>
          }
        >
          <OperationsContent />
        </Suspense>
      </div>
    </PageContainer>
  )

  async function OperationsContent() {
    const [
      actionsResult,
      approvalsResult,
      handoversResult,
      complianceResult,
      submitResult,
      riskResult,
    ] = await result
    const actions = actionsResult.status === 'fulfilled' ? actionsResult.value : null
    const approvals = approvalsResult.status === 'fulfilled' ? approvalsResult.value : null
    const handovers = handoversResult.status === 'fulfilled' ? handoversResult.value : null
    const compliance = complianceResult.status === 'fulfilled' ? complianceResult.value : null
    const risk = riskResult.status === 'fulfilled' ? riskResult.value : null
    const failed = [
      actionsResult,
      approvalsResult,
      handoversResult,
      complianceResult,
      submitResult,
      riskResult,
    ].some((item) => item.status === 'rejected')
    const approvalHref =
      '/approvals/awaiting?status=pending' +
      (context.activePropertyId ? '&property=' + context.activePropertyId : '')
    const kpis = [
      {
        name: 'Open actions',
        value: actions && sum(actions.groups, 'open'),
        href: actionHref,
        show: actionsAccess,
        icon: ClipboardList,
      },
      {
        name: 'Pending approvals',
        value: approvals && sum(approvals.groups, 'pending'),
        href: approvalHref,
        show: approvalsAccess,
        icon: ClipboardCheck,
      },
      {
        name: 'Unacknowledged handovers',
        value: handovers && sum(handovers.groups, 'pending'),
        href: handoverHref,
        show: handoverAccess,
        icon: MessageSquare,
      },
      {
        name: 'Overdue actions',
        value: actions && sum(actions.groups, 'overdue'),
        href: overdueHref,
        show: actionsAccess,
        icon: FileClock,
      },
    ].filter((item) => item.show)
    const deadlines = [
      ...(actions?.upcoming ?? []),
      ...(compliance?.upcoming ?? []),
      ...(risk?.upcoming ?? []),
    ]
      .sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? '') || a.id.localeCompare(b.id))
      .slice(0, 6)
    const names = new Map(context.properties.map((property) => [property.id, property.name]))
    const list = (items: WorkItem[], empty: string) =>
      items.length ? (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">
          {items.map((item) => (
            <li
              key={item.source + item.id}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3"
            >
              <div className="min-w-0">
                <Link
                  href={item.href}
                  prefetch={false}
                  className="text-sm font-semibold break-words hover:underline"
                >
                  {item.title}
                </Link>
                <p className={`${muted} break-words`}>
                  {label(item.source)}
                  {item.propertyId && names.get(item.propertyId)
                    ? ` · ${names.get(item.propertyId)}`
                    : ''}
                </p>
              </div>
              <div className="flex max-w-full flex-wrap items-center gap-2 text-xs">
                {item.priority && (
                  <span className="rounded bg-slate-100 px-2 py-1 capitalize dark:bg-slate-800">
                    {label(item.priority)}
                  </span>
                )}
                <span className="capitalize">{label(item.status.replaceAll('_', ' '))}</span>
                {item.dueOn && (
                  <time
                    dateTime={item.dueOn}
                    className={
                      item.dueOn < today ? 'font-semibold text-red-700 dark:text-red-300' : muted
                    }
                  >
                    {new Intl.DateTimeFormat(ctx.locale, {
                      dateStyle: 'medium',
                      timeZone: 'UTC',
                    }).format(new Date(item.dueOn))}
                  </time>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={muted}>{label(empty)}</p>
      )
    const feeds = { actions, approvals, handover: handovers, compliance }
    const work = expanded && source ? feeds[source.id as keyof typeof feeds] : null
    const items = expanded
      ? (work?.assignments ?? [])
      : Object.values(feeds)
          .flatMap((feed) => feed?.assignments ?? [])
          .sort(
            (a, b) =>
              urgency(a, today) - urgency(b, today) ||
              (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'),
          )
          .slice(0, limit)
    const quickActions =
      submitResult.status === 'fulfilled' && submitResult.value
        ? [...quick, { title: 'Request approval', href: '/approvals/new' }]
        : quick
    const propertyPageSize = 6
    const propertyPage = parseListParams(
      { page: search.propertyPage },
      {
        sort: 'name',
        dir: 'asc',
        allowedSorts: ['name'] as const,
      },
    ).page
    const selected = context.activePropertyId
      ? context.properties.filter((property) => property.id === context.activePropertyId)
      : context.properties
    const panels: Record<WidgetId, ReactNode> = {
      actions: (
        <Panel
          title={label(widgets.actions)}
          action={
            <Link className={textLink} href="/dashboard?view=work">
              {label('View all')}
            </Link>
          }
        >
          {list(
            items,
            failed
              ? 'No work could be shown from the available sources.'
              : 'Nothing is waiting for you in this context.',
          )}
        </Panel>
      ),
      deadlines: (
        <Panel title={label(widgets.deadlines)} icon={<CalendarClock size={18} aria-hidden />}>
          {list(deadlines, 'No upcoming deadlines in the available sources.')}
        </Panel>
      ),
      properties: (
        <Panel title={label(widgets.properties)}>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {selected
              .slice((propertyPage - 1) * propertyPageSize, propertyPage * propertyPageSize)
              .map((property) => {
                const counts = actions?.groups.find((group) => group.propertyId === property.id)
                const pending =
                  approvals?.groups.find((group) => group.propertyId === property.id)?.pending ?? 0
                const shifts =
                  handovers?.groups.find((group) => group.propertyId === property.id)?.recent ?? 0
                const denominator = (counts?.open ?? 0) + (counts?.closed ?? 0)
                return (
                  <li key={property.id} className="space-y-1 py-2">
                    {context.activePropertyId ? (
                      <p className="text-sm font-semibold break-words">{property.name}</p>
                    ) : (
                      <form action={openDashboardProperty}>
                        <input type="hidden" name="property" value={property.id} />
                        <button className={textLink} type="submit">
                          {property.name}
                        </button>
                      </form>
                    )}
                    <p className={`${muted} flex flex-wrap gap-x-3 gap-y-1`}>
                      {actions && (
                        <>
                          <span>
                            {counts?.open ?? 0} {label('open')}
                          </span>
                          <span>
                            {counts?.overdue ?? 0} {label('overdue')}
                          </span>
                        </>
                      )}
                      {approvals && (
                        <span>
                          {pending} {label('awaiting your approval')}
                        </span>
                      )}
                      {handovers && (
                        <span>
                          {shifts} {label('handovers in 7 days')}
                        </span>
                      )}
                      {counts && denominator > 0 && (
                        <span>
                          {Math.round((100 * counts.closed) / denominator)}%{' '}
                          {label('actions completed')}
                        </span>
                      )}
                    </p>
                  </li>
                )
              })}
          </ul>
          {selected.length > propertyPageSize && (
            <Pagination
              basePath="/dashboard"
              currentParams={search}
              total={selected.length}
              page={propertyPage}
              perPage={propertyPageSize}
              pageParamKey="propertyPage"
            />
          )}
        </Panel>
      ),
      shortcuts:
        quickActions.length > 0 ? (
          <Panel title={label(widgets.shortcuts)}>
            <div className="flex flex-wrap gap-2">
              {quickActions.map((item) => (
                <Link
                  prefetch={false}
                  key={item.href}
                  href={item.href}
                  className={`${control} inline-flex items-center gap-1`}
                >
                  <Plus size={14} aria-hidden />
                  {label(item.title)}
                </Link>
              ))}
            </div>
          </Panel>
        ) : null,
      compliance: (
        <Panel
          title={label(widgets.compliance)}
          action={
            <>
              {riskAccess && (
                <Link className={textLink} href="/hospitality/risk">
                  {label('Risk register')}
                </Link>
              )}
              {complianceAccess && (
                <Link className={textLink} href="/compliance/mine">
                  {label('My compliance')}
                </Link>
              )}
            </>
          }
        >
          {list(
            [
              ...(risk?.due ?? []),
              ...(compliance?.assignments ?? []).filter((item) => item.source === 'Compliance'),
            ].slice(0, 6),
            'No outstanding obligations in the current preview.',
          )}
        </Panel>
      ),
      training: (
        <Panel
          title={label(widgets.training)}
          action={
            <Link className={textLink} href="/compliance/mine?kind=training">
              {label('My training obligations')}
            </Link>
          }
        >
          {list(
            (compliance?.assignments ?? []).filter((item) => item.source === 'Training'),
            'No outstanding training in the current preview.',
          )}
        </Panel>
      ),
      handover: (
        <Panel
          title={label(widgets.handover)}
          action={
            <Link className={textLink} href="/hospitality/handover?view=history">
              {label('History')}
            </Link>
          }
        >
          <p className={muted}>
            {handovers
              ? `${sum(handovers.groups, 'recent')} ${label('handovers in the last seven days')}`
              : label('Handover activity unavailable.')}
          </p>
        </Panel>
      ),
      approvals: (
        <Panel
          title={label(widgets.approvals)}
          action={
            <Link className={textLink} href="/approvals/my">
              {label('My requests')}
            </Link>
          }
        >
          <p className={muted}>
            {approvals
              ? `${sum(approvals.groups, 'pending')} ${label('awaiting your approval')}`
              : label('Approval activity unavailable.')}
          </p>
        </Panel>
      ),
    }

    return (
      <>
        {failed && (
          <p role="status" className="uv-surface p-3 text-sm">
            {label('Some dashboard data is temporarily unavailable.')}
          </p>
        )}
        {kpis.length > 0 && (
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {kpis.map(({ name, value, href, icon: Icon }) => (
              <Link
                key={name}
                href={href}
                className="uv-surface min-w-0 p-3 hover:shadow-sm sm:p-4"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className={`${muted} break-words`}>{label(name)}</span>
                  <Icon
                    size={17}
                    className="hidden shrink-0 text-[rgb(var(--color-accent))] sm:block"
                    aria-hidden
                  />
                </span>
                <span className="mt-2 block text-2xl font-semibold tabular-nums sm:text-3xl">
                  {value ?? '—'}
                </span>
              </Link>
            ))}
          </div>
        )}
        {expanded ? (
          <Panel
            title={label(widgets.actions)}
            action={
              <Link href="/dashboard" className={textLink}>
                {label('Back to dashboard')}
              </Link>
            }
          >
            <form action="/dashboard" method="get" className="mb-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="view" value="work" />
              <label className="grid min-w-0 gap-1 text-sm">
                {label('Source')}
                <Select className={control} name="source" defaultValue={source?.id}>
                  {sources.map((item) => (
                    <option key={item.id} value={item.id}>
                      {label(item.name)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                {label('Search')}
                <input
                  className={control}
                  type="search"
                  name="q"
                  maxLength={120}
                  defaultValue={scope.q}
                />
              </label>
              <Button type="submit" size="sm">
                {label('Apply filters')}
              </Button>
            </form>
            {list(items, 'No matching work in this source.')}
            <Pagination
              basePath="/dashboard"
              currentParams={search}
              total={work?.total ?? 0}
              page={page}
              perPage={limit}
            />
          </Panel>
        ) : visible.length > 0 ? (
          <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map(
              (item) =>
                panels[item.id] && (
                  <div
                    key={item.id}
                    className={item.id === 'actions' ? 'min-w-0 md:col-span-2' : 'min-w-0'}
                  >
                    {panels[item.id]}
                  </div>
                ),
            )}
          </div>
        ) : (
          <p className="uv-surface p-5 text-sm">
            {label('No dashboard widgets are enabled for this workspace.')}
          </p>
        )}
      </>
    )
  }
}

function Panel({
  title,
  action,
  icon,
  children,
}: {
  title: string
  action?: ReactNode
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="uv-surface min-w-0 space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {icon}
          {title}
        </h2>
        {action && (
          <div className="flex items-center gap-1">
            {action}
            <ArrowRight size={13} aria-hidden />
          </div>
        )}
      </div>
      {children}
    </section>
  )
}

function sum<K extends string>(groups: Array<Record<K, number>>, key: K) {
  return groups.reduce((total, group) => total + group[key], 0)
}

function urgency(item: WorkItem, today: string) {
  if (item.dueOn && item.dueOn < today) return 0
  if (item.priority === 'critical' || item.priority === 'urgent') return 1
  if (item.priority === 'high' || item.priority === 'important') return 2
  return 3
}
