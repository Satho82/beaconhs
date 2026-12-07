import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import { hospitalityProperties, orgUnits, peopleAssignments } from '@beaconhs/db/schema'
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from '@beaconhs/ui'
import Link from 'next/link'
import type { RequestContext } from '@beaconhs/tenant'
import { parseListParams, pickString } from '@/lib/list-params'
import { FilterChips } from '@/components/filter-bar'
import { SearchInput } from '@/components/search-input'
import { Pagination } from '@/components/pagination'
import { PeopleActionForm } from '../_components/action-form'
import { EmploymentFields } from '../_components/employment-fields'
import {
  addPropertyAssignment,
  endPropertyAssignment,
  saveWorkforceDetails,
} from '../_actions/assignments'

export function EmploymentDetails({
  personId,
  metadata,
  canEdit,
}: {
  personId: string
  metadata: Record<string, unknown>
  canEdit: boolean
}) {
  const kind = metadata.employmentType === 'contractor' ? 'contractor' : 'employee'
  const company = typeof metadata.company === 'string' ? metadata.company : ''
  const service = typeof metadata.serviceCategory === 'string' ? metadata.serviceCategory : ''
  return (
    <Card>
      <CardHeader>
        <CardTitle>Employment & contractor details</CardTitle>
      </CardHeader>
      <CardContent>
        {canEdit ? (
          <PeopleActionForm action={saveWorkforceDetails} label="Save employment details">
            <input type="hidden" name="personId" value={personId} />
            <EmploymentFields employmentType={kind} company={company} serviceCategory={service} />
          </PeopleActionForm>
        ) : (
          <dl className="grid gap-3 sm:grid-cols-3">
            <div>
              <dt>Employment type</dt>
              <dd>{kind}</dd>
            </div>
            <div>
              <dt>Company</dt>
              <dd>{company || '—'}</dd>
            </div>
            <div>
              <dt>Service category</dt>
              <dd>{service || '—'}</dd>
            </div>
          </dl>
        )}
        <p className="mt-3 text-sm text-slate-500">
          Compliance requirements and supporting certificates stay on this person’s Compliance and
          Documents & files tabs.
        </p>
      </CardContent>
    </Card>
  )
}

export async function PropertyAssignmentsPanel({
  ctx,
  personId,
  canEdit,
  sp,
}: {
  ctx: RequestContext
  personId: string
  canEdit: boolean
  sp: Record<string, string | string[] | undefined>
}) {
  const params = parseListParams(sp, {
    perPage: 10,
    sort: 'date',
    dir: 'desc',
    allowedSorts: ['date'],
  })
  const { rows, total, sites } = await ctx.db(async (tx) => {
    const period = pickString(sp.period)
    const filters = and(
      eq(peopleAssignments.tenantId, ctx.tenantId),
      eq(peopleAssignments.personId, personId),
      period === 'current'
        ? sql`${peopleAssignments.validFrom} <= current_date and (${peopleAssignments.validTo} is null or ${peopleAssignments.validTo} >= current_date)`
        : period === 'past'
          ? sql`${peopleAssignments.validTo} < current_date`
          : period === 'future'
            ? sql`${peopleAssignments.validFrom} > current_date`
            : undefined,
      params.q
        ? or(
            ilike(orgUnits.name, `%${params.q}%`),
            ilike(hospitalityProperties.name, `%${params.q}%`),
          )
        : undefined,
    )
    const joinProperty = and(
      eq(hospitalityProperties.tenantId, orgUnits.tenantId),
      sql`${hospitalityProperties.id}::text = ${orgUnits.metadata}->>'hospitalityPropertyId'`,
      isNull(hospitalityProperties.deletedAt),
    )
    const [tot] = await tx
      .select({ c: count() })
      .from(peopleAssignments)
      .innerJoin(orgUnits, eq(orgUnits.id, peopleAssignments.orgUnitId))
      .leftJoin(hospitalityProperties, joinProperty)
      .where(filters)
    const rows = await tx
      .select({
        assignment: peopleAssignments,
        site: orgUnits.name,
        property: hospitalityProperties.name,
      })
      .from(peopleAssignments)
      .innerJoin(orgUnits, eq(orgUnits.id, peopleAssignments.orgUnitId))
      .leftJoin(hospitalityProperties, joinProperty)
      .where(filters)
      .orderBy(desc(peopleAssignments.validFrom), asc(peopleAssignments.id))
      .limit(params.perPage)
      .offset((params.page - 1) * params.perPage)
    const sites = canEdit
      ? await tx
          .select({ id: orgUnits.id, name: orgUnits.name, property: hospitalityProperties.name })
          .from(orgUnits)
          .innerJoin(hospitalityProperties, joinProperty)
          .where(and(eq(orgUnits.tenantId, ctx.tenantId), isNull(orgUnits.deletedAt)))
          .orderBy(asc(hospitalityProperties.name), asc(orgUnits.name))
      : []
    return { rows, total: Number(tot?.c ?? 0), sites }
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Property assignments</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm text-slate-500">
          Assignments are inclusive of both dates. Only assignments and properties visible in your
          current scope appear here.
        </p>
        <div className="flex flex-wrap gap-3">
          <SearchInput placeholder="Search property or site…" />
          <FilterChips
            basePath={`/people/${personId}`}
            currentParams={sp}
            paramKey="period"
            label="Period"
            options={[
              { value: 'current', label: 'Current' },
              { value: 'past', label: 'Past' },
              { value: 'future', label: 'Future' },
            ]}
          />
        </div>
        {rows.length === 0 && <p>No matching assignments in your current scope.</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              <tr>
                <th className="p-3">Property</th>
                <th className="p-3">Start Date</th>
                <th className="p-3">End Date</th>
                {canEdit && <th className="p-3">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map(({ assignment, site, property }) => (
                <tr key={assignment.id}>
                  <td className="p-3 font-medium">
                    {property ?? site}
                    {property && property !== site && (
                      <span className="block text-xs text-slate-500">{site}</span>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap">{assignment.validFrom}</td>
                  <td className="p-3 whitespace-nowrap">{assignment.validTo ?? '—'}</td>
                  {canEdit && (
                    <td className="p-3">
                      <details>
                        <summary className="cursor-pointer text-xs font-medium">
                          Edit end date
                        </summary>
                        <PeopleActionForm action={endPropertyAssignment} label="Save end date">
                          <input type="hidden" name="personId" value={personId} />
                          <input type="hidden" name="assignmentId" value={assignment.id} />
                          <label className="text-sm">
                            End date
                            <Input
                              type="date"
                              name="validTo"
                              min={assignment.validFrom}
                              defaultValue={assignment.validTo ?? ''}
                              required
                            />
                          </label>
                        </PeopleActionForm>
                      </details>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          basePath={`/people/${personId}`}
          currentParams={sp}
          page={params.page}
          perPage={params.perPage}
          total={total}
        />
        {canEdit && (
          <details className="border-t pt-4">
            <summary className="mb-3 cursor-pointer text-sm font-medium text-blue-700 dark:text-blue-200">
              + Assign Property
            </summary>
            {sites.length ? (
              <PeopleActionForm action={addPropertyAssignment} label="Add property assignment">
                <input type="hidden" name="personId" value={personId} />
                <label className="text-sm">
                  Property / site
                  <Select name="orgUnitId" defaultValue="" required>
                    <option value="" disabled>
                      Select property / site
                    </option>
                    {sites.map((site) => (
                      <option value={site.id} key={site.id}>
                        {site.property} · {site.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    Start date
                    <Input type="date" name="validFrom" required />
                  </label>
                  <label className="text-sm">
                    End date (optional)
                    <Input type="date" name="validTo" />
                  </label>
                </div>
              </PeopleActionForm>
            ) : (
              <p>No mapped property sites are available in your current scope.</p>
            )}
          </details>
        )}
        <Link href={`/people/${personId}?tab=activity`}>
          <Button variant="outline">View assignment activity</Button>
        </Link>
      </CardContent>
    </Card>
  )
}
