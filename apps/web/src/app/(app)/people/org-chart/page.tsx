import Link from 'next/link'
import { and, eq, isNull, asc, sql, ilike, or } from 'drizzle-orm'
import { Badge, Button, PageHeader } from '@beaconhs/ui'
import {
  people,
  departments,
  orgUnits,
  peopleAssignments,
  hospitalityProperties,
} from '@beaconhs/db/schema'
import { primaryPersonTitleName } from '@beaconhs/db'
import { requireModuleManage } from '@/lib/module-admin/guard'
import { ListPageLayout } from '@/components/page-layout'
import { SearchInput } from '@/components/search-input'
import { Pagination } from '@/components/pagination'
import { FilterChips } from '@/components/filter-bar'
import { parseListParams, pickString, isUuid } from '@/lib/list-params'
import { PeopleSubNav } from '../_components/people-sub-nav'
import { workforceFilters } from '../_lib/directory-filters'
import { TreeNode } from './_tree-node'
import { buildOrgForest, organisationPath } from './_forest'

export const metadata = { title: 'Organisational chart' }
export const dynamic = 'force-dynamic'

export default async function OrgChartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const params = parseListParams(sp, {
    perPage: 25,
    sort: 'name',
    dir: 'asc',
    allowedSorts: ['name'],
  })
  const ctx = await requireModuleManage('people')
  const rootParam = pickString(sp.root)
  const department = pickString(sp.department)
  const { rows, assignments, units, properties, depts } = await ctx.db(async (tx) => {
    const rows = await tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        jobTitle: primaryPersonTitleName(people.id, people.tenantId),
        managerPersonId: people.managerPersonId,
        department: departments.name,
      })
      .from(people)
      .leftJoin(departments, eq(departments.id, people.departmentId))
      .where(
        and(
          eq(people.tenantId, ctx.tenantId),
          isNull(people.deletedAt),
          eq(people.status, 'active'),
          ...workforceFilters(sp),
          department
            ? isUuid(department)
              ? eq(people.departmentId, department)
              : sql`false`
            : undefined,
          params.q
            ? or(ilike(people.firstName, `%${params.q}%`), ilike(people.lastName, `%${params.q}%`))
            : undefined,
        ),
      )
      .orderBy(asc(people.lastName), asc(people.firstName), asc(people.id))
    const assignments = await tx
      .select({ personId: peopleAssignments.personId, orgUnitId: peopleAssignments.orgUnitId })
      .from(peopleAssignments)
      .where(
        and(
          eq(peopleAssignments.tenantId, ctx.tenantId),
          sql`${peopleAssignments.validFrom} <= current_date`,
          sql`(${peopleAssignments.validTo} is null or ${peopleAssignments.validTo} >= current_date)`,
        ),
      )
    const units = await tx
      .select({ id: orgUnits.id, name: orgUnits.name, parentId: orgUnits.parentId })
      .from(orgUnits)
      .where(and(eq(orgUnits.tenantId, ctx.tenantId), isNull(orgUnits.deletedAt)))
    const properties = await tx
      .select({ id: hospitalityProperties.id, name: hospitalityProperties.name })
      .from(hospitalityProperties)
      .where(
        and(
          eq(hospitalityProperties.tenantId, ctx.tenantId),
          isNull(hospitalityProperties.deletedAt),
        ),
      )
      .orderBy(asc(hospitalityProperties.name))
    const depts = await tx
      .select({ id: departments.id, name: departments.name })
      .from(departments)
      .where(eq(departments.tenantId, ctx.tenantId))
      .orderBy(asc(departments.name))
    return { rows, assignments, units, properties, depts }
  })
  const unitsById = new Map(units.map((unit) => [unit.id, unit]))
  const locations = new Map<string, Set<string>>()
  for (const assignment of assignments) {
    const path = organisationPath(assignment.orgUnitId, unitsById)
    if (!path) continue
    const names = locations.get(assignment.personId) ?? new Set<string>()
    names.add(path)
    locations.set(assignment.personId, names)
  }
  const roots = buildOrgForest(
    rows.map((row) => ({ ...row, locations: [...(locations.get(row.id) ?? [])] })),
    rootParam,
  )
  const pageRoots = roots.slice((params.page - 1) * params.perPage, params.page * params.perPage)
  return (
    <ListPageLayout
      header={
        <>
          <PeopleSubNav active="org-chart" />
          <PageHeader
            title="Organisational chart"
            description="Reporting lines, departments and current organisation / property assignments."
            actions={
              <Link href="/people">
                <Button variant="outline">People directory</Button>
              </Link>
            }
          />
          <div className="flex flex-wrap gap-3">
            <SearchInput placeholder="Search people…" />
            <FilterChips
              basePath="/people/org-chart"
              currentParams={sp}
              paramKey="property"
              label="Property"
              options={properties.map((p) => ({ value: p.id, label: p.name }))}
            />
            <FilterChips
              basePath="/people/org-chart"
              currentParams={sp}
              paramKey="department"
              label="Department"
              options={depts.map((d) => ({ value: d.id, label: d.name }))}
            />
            <Badge variant="secondary">{rows.length} visible people</Badge>
          </div>
          <p className="text-sm text-slate-500">
            Reporting lines use the saved manager relationship. Filters may place a person at the
            top when their manager is outside this view. Property access follows your current role
            scope.
          </p>
          {rootParam && <Link href="/people/org-chart">Show full chart</Link>}
        </>
      }
    >
      {pageRoots.length ? (
        <div className="space-y-2">
          {pageRoots.map((root) => (
            <TreeNode key={root.id} node={root} depth={0} />
          ))}
        </div>
      ) : (
        <p>No matching people in this view.</p>
      )}
      <Pagination
        basePath="/people/org-chart"
        currentParams={sp}
        page={params.page}
        perPage={params.perPage}
        total={roots.length}
      />
      <p className="text-xs text-slate-500">
        Pagination counts top-level reporting groups; each group includes its visible reports.
      </p>
    </ListPageLayout>
  )
}
