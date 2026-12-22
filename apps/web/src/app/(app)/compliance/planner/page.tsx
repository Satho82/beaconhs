import Link from 'next/link'
import { and, asc, count, eq, gte, ilike, inArray, isNull, lte } from 'drizzle-orm'
import { Badge, Button, PageHeader, Select } from '@beaconhs/ui'
import {
  attachments,
  complianceObligations,
  compliancePlannerEvidence,
  compliancePlannerItems,
  compliancePlannerRecords,
  compliancePlannerScheduleVersions,
  hospitalityProperties,
} from '@beaconhs/db/schema'
import {
  plannerVersionDueDates,
  plannerMonthStatus,
  type PlannerFrequency,
} from '@beaconhs/compliance'
import { assertCan, can } from '@beaconhs/tenant'
import { PageContainer } from '@/components/page-layout'
import { Pagination } from '@/components/pagination'
import { getGeneratedValueTranslations } from '@/i18n/generated.server'
import { requireRequestContext } from '@/lib/auth'
import { attachmentUrl } from '@/lib/attachment-url'
import { isUuid, parseListParams, pickString } from '@/lib/list-params'
import { assertTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { hospitalityPropertyWhere } from '@/lib/hospitality/property-access'
import { ComplianceSubNav } from '../_sub-nav'
import { archivePlannerItem, createPlannerItem, updatePlannerItem } from './actions'
import { CompleteCheck } from './complete-check'
import { PlannerImport } from './planner-import'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const styles = {
  complete: 'bg-emerald-600 text-white',
  due: 'bg-amber-300 text-slate-900',
  overdue: 'bg-red-600 text-white',
  upcoming: 'bg-slate-100 text-slate-700',
  not_scheduled: 'bg-slate-100 text-slate-400',
}
const label: Record<string, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  six_monthly: 'Every six months',
  yearly: 'Yearly',
}
export default async function CompliancePlanner({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const t = await getGeneratedValueTranslations()
  const search = await searchParams
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.compliance')
  assertCan(ctx, 'compliance.read')
  const params = parseListParams(search, { sort: 'title', allowedSorts: ['title'] as const })
  const currentYear = new Date().getUTCFullYear()
  const rawYear = Number(pickString(search.year) ?? currentYear)
  const year =
    Number.isInteger(rawYear) && rawYear >= 1900 && rawYear <= 9998 ? rawYear : currentYear
  const propertyId = pickString(search.property)
  const selectedId = pickString(search.item)
  const selectedMonth = Number(pickString(search.month))
  const showArchived = pickString(search.archived) === '1'
  const where = and(
    eq(compliancePlannerItems.tenantId, ctx.tenantId),
    showArchived ? undefined : isNull(compliancePlannerItems.archivedAt),
    showArchived ? undefined : eq(complianceObligations.status, 'active'),
    isNull(hospitalityProperties.deletedAt),
    hospitalityPropertyWhere(ctx, hospitalityProperties.id),
    isUuid(propertyId ?? '') ? eq(compliancePlannerItems.propertyId, propertyId!) : undefined,
    params.q ? ilike(complianceObligations.title, `%${params.q}%`) : undefined,
  )
  const data = await ctx.db(async (tx) => {
    const properties = await tx
      .select({ id: hospitalityProperties.id, name: hospitalityProperties.name })
      .from(hospitalityProperties)
      .where(
        and(
          eq(hospitalityProperties.tenantId, ctx.tenantId),
          isNull(hospitalityProperties.deletedAt),
          hospitalityPropertyWhere(ctx, hospitalityProperties.id),
        ),
      )
      .orderBy(asc(hospitalityProperties.name))
    const base = () =>
      tx
        .select({
          item: compliancePlannerItems,
          obligation: complianceObligations,
          property: hospitalityProperties,
        })
        .from(compliancePlannerItems)
        .innerJoin(
          complianceObligations,
          and(
            eq(complianceObligations.tenantId, compliancePlannerItems.tenantId),
            eq(complianceObligations.id, compliancePlannerItems.obligationId),
          ),
        )
        .innerJoin(
          hospitalityProperties,
          and(
            eq(hospitalityProperties.tenantId, compliancePlannerItems.tenantId),
            eq(hospitalityProperties.id, compliancePlannerItems.propertyId),
          ),
        )
    const rows = await base()
      .where(where)
      .orderBy(asc(complianceObligations.title), asc(compliancePlannerItems.id))
      .limit(params.perPage)
      .offset((params.page - 1) * params.perPage)
    const [total] = await tx
      .select({ value: count() })
      .from(compliancePlannerItems)
      .innerJoin(
        complianceObligations,
        and(
          eq(complianceObligations.tenantId, compliancePlannerItems.tenantId),
          eq(complianceObligations.id, compliancePlannerItems.obligationId),
        ),
      )
      .innerJoin(
        hospitalityProperties,
        and(
          eq(hospitalityProperties.tenantId, compliancePlannerItems.tenantId),
          eq(hospitalityProperties.id, compliancePlannerItems.propertyId),
        ),
      )
      .where(where)
    const ids = rows.map((r) => r.item.id)
    const versions = ids.length
      ? await tx
          .select()
          .from(compliancePlannerScheduleVersions)
          .where(
            and(
              eq(compliancePlannerScheduleVersions.tenantId, ctx.tenantId),
              inArray(compliancePlannerScheduleVersions.itemId, ids),
            ),
          )
      : []
    const records = ids.length
      ? await tx
          .select()
          .from(compliancePlannerRecords)
          .where(
            and(
              eq(compliancePlannerRecords.tenantId, ctx.tenantId),
              inArray(compliancePlannerRecords.itemId, ids),
              gte(compliancePlannerRecords.dueOn, `${year}-01-01`),
              lte(compliancePlannerRecords.dueOn, `${year}-12-31`),
            ),
          )
      : []
    const recordIds = records
      .filter((r) => r.itemId === selectedId && Number(r.dueOn.slice(5, 7)) === selectedMonth)
      .map((r) => r.id)
    const evidence = recordIds.length
      ? await tx
          .select({
            recordId: compliancePlannerEvidence.recordId,
            id: attachments.id,
            filename: attachments.filename,
          })
          .from(compliancePlannerEvidence)
          .innerJoin(
            attachments,
            and(
              eq(attachments.tenantId, compliancePlannerEvidence.tenantId),
              eq(attachments.id, compliancePlannerEvidence.attachmentId),
            ),
          )
          .where(
            and(
              eq(compliancePlannerEvidence.tenantId, ctx.tenantId),
              inArray(compliancePlannerEvidence.recordId, recordIds),
            ),
          )
      : []
    return { properties, rows, total: total?.value ?? 0, records, evidence, versions }
  })
  const datesFor = (itemId: string) => {
    const row = data.rows.find((entry) => entry.item.id === itemId)
    const archivedOn = row?.item.archivedAt
      ? new Intl.DateTimeFormat('en-CA', {
          timeZone: row.property.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(row.item.archivedAt)
      : null
    return plannerVersionDueDates(
      data.versions
        .filter((v) => v.itemId === itemId)
        .map((v) => ({
          firstDueOn: v.firstDueOn,
          untilOn: v.untilOn,
          frequency: v.frequency as PlannerFrequency,
        })),
      year,
    ).filter(
      (due) =>
        !archivedOn ||
        due <= archivedOn ||
        data.records.some((r) => r.itemId === itemId && r.dueOn === due),
    )
  }
  const selected = data.rows.find((r) => r.item.id === selectedId)
  const month =
    Number.isInteger(selectedMonth) && selectedMonth >= 1 && selectedMonth <= 12 ? selectedMonth : 0
  const href = (item: string, m: number) => {
    const q = new URLSearchParams()
    for (const [key, v] of Object.entries(search))
      if (typeof v === 'string' && !['item', 'month'].includes(key)) q.set(key, v)
    q.set('item', item)
    q.set('month', String(m))
    return `/compliance/planner?${q}`
  }
  return (
    <PageContainer>
      <PageHeader
        title={t('Compliance planner')}
        description={t('Plan and review hotel compliance checks by month.')}
      />
      <ComplianceSubNav active="planner" />
      <form className="mt-4 flex flex-wrap gap-2">
        <label>
          {t('Hotel')}{' '}
          <Select
            className="bg-background rounded border p-2"
            name="property"
            defaultValue={propertyId ?? ''}
          >
            <option value="">{t('All accessible hotels')}</option>
            {data.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <label>
          {t('Year')}{' '}
          <input
            className="bg-background w-24 rounded border p-2"
            name="year"
            type="number"
            min={1900}
            max={9998}
            defaultValue={year}
          />
        </label>
        <label>
          {t('Search')}{' '}
          <input className="bg-background rounded border p-2" name="q" defaultValue={params.q} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="archived" value="1" defaultChecked={showArchived} />
          {t('Include archived')}
        </label>
        <Button type="submit">{t('Apply')}</Button>
      </form>
      {can(ctx, 'compliance.planner.manage') && (
        <details className="my-4 rounded border p-4">
          <summary className="cursor-pointer font-medium">{t('Add compliance item')}</summary>
          <form action={createPlannerItem} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label>
              {t('Hotel')}
              <Select
                required
                name="propertyId"
                className="bg-background block w-full rounded border p-2"
              >
                <option value="">{t('Choose hotel')}</option>
                {data.properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              {t('What needs checking')}
              <input
                required
                name="title"
                maxLength={200}
                className="bg-background block w-full rounded border p-2"
              />
            </label>
            <label>
              {t('Responsible person or contractor')}
              <input
                name="responsible"
                maxLength={200}
                className="bg-background block w-full rounded border p-2"
              />
            </label>
            <label>
              {t('First due date')}
              <input
                required
                type="date"
                name="firstDueOn"
                className="bg-background block w-full rounded border p-2"
              />
            </label>
            <label>
              {t('Frequency')}
              <Select
                name="frequency"
                defaultValue="weekly"
                className="bg-background block w-full rounded border p-2"
              >
                {Object.entries(label).map(([key, value]) => (
                  <option key={key} value={key}>
                    {t(value)}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              {t('Evidence required')}
              <Select
                name="evidencePolicy"
                defaultValue="either"
                className="bg-background block w-full rounded border p-2"
              >
                <option value="either">{t('Signed check or document')}</option>
                <option value="signed">{t('Signed check')}</option>
                <option value="document">{t('Document')}</option>
                <option value="both">{t('Signed check and document')}</option>
              </Select>
            </label>
            <label className="sm:col-span-2">
              {t('Instructions')}
              <textarea
                name="instructions"
                maxLength={4000}
                className="bg-background block w-full rounded border p-2"
              />
            </label>
            <Button type="submit">{t('Save item')}</Button>
          </form>
        </details>
      )}
      {can(ctx, 'compliance.planner.manage') && <PlannerImport properties={data.properties} />}
      <div className="mt-4 overflow-x-auto rounded border">
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="bg-muted/40 text-left">
              <th className="p-2">{t('Check')}</th>
              <th className="p-2">{t('By whom')}</th>
              <th className="p-2">{t('Frequency')}</th>
              {months.map((m) => (
                <th key={m} className="p-2">
                  {t(m)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map(({ item, obligation, property }) => {
              const dates = datesFor(item.id)
              const today = new Intl.DateTimeFormat('en-CA', {
                timeZone: property.timezone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(new Date())
              return (
                <tr key={item.id} className="border-t">
                  <td className="p-2">
                    <span className="font-medium">{obligation.title}</span>
                    <span className="text-muted-foreground block text-xs">{property.name}</span>
                  </td>
                  <td className="p-2">{item.responsible ?? '—'}</td>
                  <td className="p-2">{t(label[item.frequency] ?? item.frequency)}</td>
                  {months.map((m, index) => {
                    const matching = dates.filter((d) => Number(d.slice(5, 7)) === index + 1)
                    const occurrences = matching.map((d) => ({
                      dueOn: d,
                      completedAt:
                        data.records.find((r) => r.itemId === item.id && r.dueOn === d)
                          ?.completedAt ?? null,
                    }))
                    const state = plannerMonthStatus(occurrences, today)
                    return (
                      <td key={m} className="p-1">
                        <Link
                          href={href(item.id, index + 1)}
                          aria-label={`${obligation.title}: ${m} ${year}, ${state}`}
                          className={`block rounded p-2 text-center ${styles[state]}`}
                        >
                          {state === 'complete'
                            ? '✓'
                            : state === 'due'
                              ? '!'
                              : state === 'overdue'
                                ? t('×')
                                : '—'}
                        </Link>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
        {data.rows.length === 0 && <p className="p-4 text-sm">{t('No compliance items found.')}</p>}
        <Pagination
          basePath="/compliance/planner"
          currentParams={search}
          total={data.total}
          page={params.page}
          perPage={params.perPage}
        />
      </div>
      <p className="mt-3 text-sm">
        {t('Green: completed · Amber: due · Red: overdue · Grey: upcoming or not scheduled')}
      </p>
      {selected && month > 0 && (
        <section className="mt-5 rounded border p-4">
          <div className="flex justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{selected.obligation.title}</h2>
              <p>
                {t(months[month - 1]!)} {year} · {selected.property.name}
              </p>
            </div>
            <Link href="/compliance/planner">{t('Close')}</Link>
          </div>
          <p className="text-muted-foreground my-3 text-sm">{selected.obligation.notes}</p>
          {!selected.item.archivedAt &&
            selected.obligation.status === 'active' &&
            can(ctx, 'compliance.planner.manage') && (
              <details className="my-3 rounded border p-3">
                <summary className="cursor-pointer font-medium">{t('Edit item')}</summary>
                <form action={updatePlannerItem} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="itemId" value={selected.item.id} />
                  <input type="hidden" name="propertyId" value={selected.item.propertyId} />
                  <label>
                    {t('What needs checking')}
                    <input
                      required
                      name="title"
                      maxLength={200}
                      defaultValue={selected.obligation.title}
                      className="bg-background block w-full rounded border p-2"
                    />
                  </label>
                  <label>
                    {t('Responsible person or contractor')}
                    <input
                      name="responsible"
                      maxLength={200}
                      defaultValue={selected.item.responsible ?? ''}
                      className="bg-background block w-full rounded border p-2"
                    />
                  </label>
                  <label>
                    {t('Frequency')}
                    <Select
                      name="frequency"
                      defaultValue={selected.item.frequency}
                      className="bg-background block w-full rounded border p-2"
                    >
                      {Object.entries(label).map(([key, value]) => (
                        <option key={key} value={key}>
                          {t(value)}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    {t('Start date for this frequency')}
                    <input
                      required
                      type="date"
                      name="firstDueOn"
                      defaultValue={selected.item.firstDueOn}
                      className="bg-background block w-full rounded border p-2"
                    />
                  </label>
                  <label>
                    {t('Evidence required')}
                    <Select
                      name="evidencePolicy"
                      defaultValue={selected.item.evidencePolicy}
                      className="bg-background block w-full rounded border p-2"
                    >
                      <option value="either">{t('Signed check or document')}</option>
                      <option value="signed">{t('Signed check')}</option>
                      <option value="document">{t('Document')}</option>
                      <option value="both">{t('Signed check and document')}</option>
                    </Select>
                  </label>
                  <label className="sm:col-span-2">
                    {t('Instructions')}
                    <textarea
                      name="instructions"
                      maxLength={4000}
                      defaultValue={selected.obligation.notes ?? ''}
                      className="bg-background block w-full rounded border p-2"
                    />
                  </label>
                  <p className="text-muted-foreground text-sm sm:col-span-2">
                    {t(
                      'A change to an active schedule starts on a future date and keeps earlier checks.',
                    )}
                  </p>
                  <Button type="submit">{t('Save changes')}</Button>
                </form>
              </details>
            )}

          {datesFor(selected.item.id)
            .filter((d) => Number(d.slice(5, 7)) === month)
            .map((d) => {
              const record = data.records.find(
                (r) => r.itemId === selected.item.id && r.dueOn === d,
              )
              const files = data.evidence.filter((f) => f.recordId === record?.id)
              return (
                <article key={d} className="my-3 rounded border p-3">
                  <div className="flex gap-3">
                    <strong>{d}</strong>
                    <Badge variant={record ? 'success' : 'secondary'}>
                      {t(record ? 'Completed' : 'Not completed')}
                    </Badge>
                  </div>
                  {record ? (
                    <>
                      <p className="mt-2 text-sm">
                        {record.actorName} ·{' '}
                        {record.completedAt.toLocaleString(ctx.locale, { timeZone: ctx.timezone })}
                      </p>
                      <p className="text-sm">
                        {t(record.signed ? 'Signed check' : 'Document evidence')}
                      </p>
                      <p className="whitespace-pre-wrap">{record.notes}</p>
                      {files.map((f) => (
                        <p key={f.id}>
                          <a
                            className="text-teal-700 underline"
                            href={attachmentUrl(f.id)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {f.filename}
                          </a>
                        </p>
                      ))}
                    </>
                  ) : !selected.item.archivedAt &&
                    selected.obligation.status === 'active' &&
                    can(ctx, 'compliance.planner.complete') ? (
                    <div className="mt-3">
                      <CompleteCheck itemId={selected.item.id} dueOn={d} />
                    </div>
                  ) : null}
                </article>
              )
            })}
          {!selected.item.archivedAt &&
            selected.obligation.status === 'active' &&
            can(ctx, 'compliance.planner.manage') && (
              <form action={archivePlannerItem} className="mt-4">
                <input type="hidden" name="itemId" value={selected.item.id} />
                <Button variant="outline" type="submit">
                  {t('Archive item')}
                </Button>
              </form>
            )}
        </section>
      )}
    </PageContainer>
  )
}
