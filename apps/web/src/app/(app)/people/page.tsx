import { getGeneratedValueTranslations, getGeneratedTranslations } from '@/i18n/generated.server'

import { GeneratedText, GeneratedValue } from '@/i18n/generated'
import Link from 'next/link'
import { Users, Download, Plus, Settings } from 'lucide-react'
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import { Button, EmptyState, PageHeader } from '@beaconhs/ui'
import { primaryPersonTitleName } from '@beaconhs/db'
import {
  departments,
  people,
  trades,
  hospitalityProperties,
  peopleAssignments,
  orgUnits,
} from '@beaconhs/db/schema'
import { can } from '@beaconhs/tenant'
import { requireRequestContext } from '@/lib/auth'
import { canManageModule } from '@/lib/module-admin/guard'
import { DownloadLink } from '@/components/download-link'
import { buildExportHref, parseListParams, pickString } from '@/lib/list-params'
import { SearchInput } from '@/components/search-input'
import { Pagination } from '@/components/pagination'
import { ListPageLayout } from '@/components/page-layout'
import { DirectoryFilters } from './_components/directory-filters'
import { listPersonDepartmentsForBulk, listPersonGroupsForBulk } from './_actions/bulk'
import { PeopleRecordsTable, type PeopleTableRow } from './_records-table'
import { workforceFilters } from './_lib/directory-filters'

export async function generateMetadata() {
  const tGenerated = await getGeneratedTranslations()
  return { title: tGenerated('m_1e9ca6c7397706') }
}

const SORTS = [
  'name',
  'employee_no',
  'title',
  'hire_date',
  'department',
  'trade',
  'status',
] as const
const STATUS_FILTERS = ['active', 'inactive', 'terminated', 'all'] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const tGeneratedValue = await getGeneratedValueTranslations()
  const tGenerated = await getGeneratedTranslations()
  const sp = await searchParams
  const params = parseListParams(sp, { sort: 'name', dir: 'asc', perPage: 25, allowedSorts: SORTS })
  // people.status is a Postgres enum — validate the param so a hand-edited URL
  // can't reach the query and fail at cast time.
  const rawStatus = pickString(sp.status) ?? 'active'
  const statusFilter: StatusFilter = (STATUS_FILTERS as readonly string[]).includes(rawStatus)
    ? (rawStatus as StatusFilter)
    : 'active'
  const departmentFilter = pickString(sp.department) ?? null
  const filteredView = Boolean(
    params.q ||
    departmentFilter ||
    sp.property ||
    sp.kind ||
    sp.company ||
    sp.service ||
    sp.role ||
    statusFilter !== 'active' ||
    params.page > 1,
  )
  const ctx = await requireRequestContext()
  const canManage = canManageModule(ctx, 'people')
  const canManageTraining = canManageModule(ctx, 'training')
  const canExport = can(ctx, 'admin.data.export') && can(ctx, 'admin.users.manage')

  const { rows, total } = await ctx.db(async (tx) => {
    const primaryTitleName = primaryPersonTitleName(people.id, people.tenantId)
    const baseFilters: SQL<unknown>[] = [isNull(people.deletedAt), ...workforceFilters(sp)]
    if (params.q) {
      const term = `%${params.q}%`
      const cond = or(
        ilike(people.firstName, term),
        ilike(people.lastName, term),
        ilike(people.email, term),
        sql`concat_ws(' ', ${people.firstName}, ${people.lastName}) ilike ${term}`,
        ilike(people.employeeNo, term),
        ilike(primaryTitleName, term),
        sql`${people.metadata}->>'company' ilike ${term}`,
        sql`${people.metadata}->>'serviceCategory' ilike ${term}`,
      )
      if (cond) baseFilters.push(cond)
    }
    const filters = [...baseFilters]
    if (statusFilter !== 'all') {
      filters.push(eq(people.status, statusFilter))
    }
    const whereClause = and(...filters)

    const dirFn = params.dir === 'asc' ? asc : desc
    const orderBy =
      params.sort === 'name'
        ? params.dir === 'asc'
          ? [asc(people.lastName), asc(people.firstName)]
          : [desc(people.lastName), desc(people.firstName)]
        : params.sort === 'employee_no'
          ? [dirFn(people.employeeNo)]
          : params.sort === 'title'
            ? [dirFn(primaryTitleName)]
            : params.sort === 'hire_date'
              ? [dirFn(people.hireDate)]
              : params.sort === 'department'
                ? [dirFn(departments.name)]
                : params.sort === 'status'
                  ? [dirFn(people.status)]
                  : [dirFn(trades.name)]

    const [tot] = await tx.select({ c: count() }).from(people).where(whereClause)
    const data = await tx
      .select({
        person: people,
        department: departments,
        trade: trades,
        primaryTitleName,
      })
      .from(people)
      .leftJoin(departments, eq(departments.id, people.departmentId))
      .leftJoin(trades, eq(trades.id, people.tradeId))
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(params.perPage)
      .offset((params.page - 1) * params.perPage)

    // status distribution for the filter chips (over the search-filtered set, ignoring status itself)
    const statusRows = await tx
      .select({ status: people.status, c: count() })
      .from(people)
      .where(and(...baseFilters))
      .groupBy(people.status)
    const statusCounts: Record<string, number> = {}
    let allCount = 0
    for (const r of statusRows) {
      statusCounts[r.status] = Number(r.c)
      allCount += Number(r.c)
    }

    return { rows: data, total: Number(tot?.c ?? 0), statusCounts, allCount }
  })

  const [groups, departmentOptions] = await Promise.all([
    listPersonGroupsForBulk(),
    listPersonDepartmentsForBulk(),
  ])
  const propertyOptions = await ctx.db((tx) =>
    tx
      .select({ id: hospitalityProperties.id, name: hospitalityProperties.name })
      .from(hospitalityProperties)
      .where(
        and(
          eq(hospitalityProperties.tenantId, ctx.tenantId),
          isNull(hospitalityProperties.deletedAt),
        ),
      )
      .orderBy(asc(hospitalityProperties.name)),
  )

  const { assignmentRows, roleOptions, companyOptions } = await ctx.db(async (tx) => ({
    assignmentRows: rows.length
      ? await tx
          .select({ personId: peopleAssignments.personId, property: hospitalityProperties.name })
          .from(peopleAssignments)
          .innerJoin(
            orgUnits,
            and(
              eq(orgUnits.id, peopleAssignments.orgUnitId),
              eq(orgUnits.tenantId, peopleAssignments.tenantId),
            ),
          )
          .innerJoin(
            hospitalityProperties,
            and(
              eq(hospitalityProperties.tenantId, orgUnits.tenantId),
              sql`${hospitalityProperties.id}::text = ${orgUnits.metadata}->>'hospitalityPropertyId'`,
            ),
          )
          .where(
            and(
              inArray(
                peopleAssignments.personId,
                rows.map(({ person }) => person.id),
              ),
              isNull(orgUnits.deletedAt),
              isNull(hospitalityProperties.deletedAt),
              sql`${peopleAssignments.validFrom} <= current_date and (${peopleAssignments.validTo} is null or ${peopleAssignments.validTo} >= current_date)`,
            ),
          )
          .orderBy(asc(hospitalityProperties.name))
      : [],
    roleOptions: await tx
      .selectDistinct({ name: primaryPersonTitleName(people.id, people.tenantId) })
      .from(people)
      .where(isNull(people.deletedAt)),
    companyOptions: await tx
      .selectDistinct({ name: sql<string>`${people.metadata}->>'company'` })
      .from(people)
      .where(
        and(isNull(people.deletedAt), sql`${people.metadata}->>'employmentType' = 'contractor'`),
      ),
  }))
  const tableRows: PeopleTableRow[] = rows.map(
    ({ person, department, trade, primaryTitleName }) => ({
      id: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      employeeNo: person.employeeNo,
      primaryTitleName,
      departmentName: department?.name ?? null,
      tradeName: trade?.name ?? null,
      hireDate: person.hireDate,
      status: person.status,
      email: person.email,
      employmentType: person.metadata.employmentType === 'contractor' ? 'contractor' : 'employee',
      properties: [
        ...new Set(assignmentRows.filter((a) => a.personId === person.id).map((a) => a.property)),
      ],
      company: typeof person.metadata.company === 'string' ? person.metadata.company : null,
      serviceCategory:
        typeof person.metadata.serviceCategory === 'string'
          ? person.metadata.serviceCategory
          : null,
    }),
  )

  return (
    <ListPageLayout
      header={
        <>
          <PageHeader
            className="[&_h1]:text-xl [&_h1]:text-blue-950 dark:[&_h1]:text-blue-100"
            title={
              sp.kind === 'contractor'
                ? 'Contractors'
                : sp.kind === 'employee'
                  ? 'Staff directory'
                  : 'Staff Directory'
            }
            description={
              sp.kind === 'contractor'
                ? 'Manage external contractors and suppliers'
                : 'All staff across your properties'
            }
            actions={
              <div className="flex items-center gap-2">
                <GeneratedValue
                  value={
                    canExport ? (
                      <DownloadLink href={buildExportHref('/people/export.csv', sp)}>
                        <Button variant="outline">
                          <Download size={14} /> Export
                        </Button>
                      </DownloadLink>
                    ) : null
                  }
                />
                <GeneratedValue
                  value={
                    canManage ? (
                      <Link href="/people/new">
                        <Button className="bg-[#f46d63] text-white hover:bg-[#e85d53]">
                          <Plus size={14} /> Add Person
                        </Button>
                      </Link>
                    ) : null
                  }
                />
              </div>
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SearchInput placeholder="Search by name, email or employee #…" />
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              {canManageTraining && (
                <Link href="/people/skills" className="hover:underline">
                  Skills & competencies
                </Link>
              )}
              {canManage && (
                <Link
                  href="/people/manage"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Settings size={14} /> Internal configurations
                </Link>
              )}
            </div>
          </div>
          <DirectoryFilters
            currentParams={sp}
            filters={[
              {
                key: 'property',
                label: 'Property',
                allLabel: 'All Properties / Portfolio',
                options: propertyOptions.map((p) => ({ value: p.id, label: p.name })),
              },
              ...(sp.kind === 'contractor'
                ? [
                    {
                      key: 'company',
                      label: 'Contractor Company',
                      allLabel: 'All Companies',
                      options: companyOptions
                        .filter((c) => c.name)
                        .map((c) => ({ value: c.name, label: c.name })),
                    },
                  ]
                : [
                    {
                      key: 'department',
                      label: 'Department',
                      allLabel: 'All Departments',
                      options: departmentOptions.map((d) => ({ value: d.id, label: d.name })),
                    },
                    {
                      key: 'role',
                      label: 'Role',
                      allLabel: 'All Roles',
                      options: roleOptions
                        .flatMap((r) => (r.name ? [{ value: r.name, label: r.name }] : []))
                        .sort((a, b) => a.label.localeCompare(b.label)),
                    },
                  ]),
              {
                key: 'status',
                label: 'Status',
                allLabel: 'All Statuses',
                defaultValue: 'active',
                options: [
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                  { value: 'terminated', label: 'Terminated' },
                ],
              },
              {
                key: 'kind',
                label: 'Type',
                allLabel: 'All Types',
                options: [
                  { value: 'employee', label: 'Staff' },
                  { value: 'contractor', label: 'Contractor' },
                ],
              },
            ]}
          />
        </>
      }
    >
      <GeneratedValue
        value={
          rows.length === 0 ? (
            <EmptyState
              icon={<Users size={32} />}
              title={tGeneratedValue(
                params.q
                  ? tGenerated('m_095a16654a31f4', { value0: params.q })
                  : filteredView
                    ? tGenerated('m_0c726da8b78d42')
                    : tGenerated('m_1038b241626b2d'),
              )}
              description={
                filteredView
                  ? tGeneratedValue('Adjust the search or filters to find matching records.')
                  : tGenerated('m_0f568be312d6e7')
              }
              action={
                canManage && !filteredView ? (
                  <Link href="/people/new">
                    <Button>
                      <GeneratedText id="m_12634c941f2fb6" />
                    </Button>
                  </Link>
                ) : null
              }
            />
          ) : (
            <>
              <PeopleRecordsTable
                rows={tableRows}
                groups={groups}
                departments={departmentOptions}
                basePath="/people"
                currentParams={sp}
                sort={params.sort}
                dir={params.dir}
                canManage={canManage}
                canExport={canExport}
              />
            </>
          )
        }
      />
      <Pagination
        basePath="/people"
        currentParams={sp}
        total={total}
        page={params.page}
        perPage={params.perPage}
      />
    </ListPageLayout>
  )
}
