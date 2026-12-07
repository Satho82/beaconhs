import Link from 'next/link'
import { redirect, notFound } from 'next/navigation'
import { and, asc, count, eq, ilike, isNull, or } from 'drizzle-orm'
import {
  hospitalityProperties,
  roleAssignments,
  roles,
  tenantUsers,
  users,
  userPermissionOverrides,
} from '@beaconhs/db/schema'
import { assignedPropertyIds, can } from '@beaconhs/tenant'
import { Badge, Button, Card, CardContent, PageHeader } from '@beaconhs/ui'
import { requireRequestContext } from '@/lib/auth'
import { PageContainer } from '@/components/page-layout'
import { SearchInput } from '@/components/search-input'
import { Pagination } from '@/components/pagination'
import { FilterChips } from '@/components/filter-bar'
import { ActivityFeed } from '@/components/activity-feed'
import { activityPageForEntity } from '@/lib/audit'
import { isUuid, mergeHref, parseListParams, pickString } from '@/lib/list-params'
import { hospitalityPropertyWhere } from '@/lib/hospitality/property-access'
import { accountVisibilityWhere } from './_visibility'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'People · User Accounts' }
const basePath = '/people/accounts'
const tabs = ['Overview', 'Roles & Permissions', 'Properties', 'Activity'] as const

export default async function PeopleAccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireRequestContext()
  if (!can(ctx, 'admin.users.manage')) redirect('/people')
  const sp = await searchParams
  const list = parseListParams(sp, {
    sort: 'name',
    dir: 'asc',
    perPage: 25,
    allowedSorts: ['name'],
  })
  const selectedId = pickString(sp.user)
  if (selectedId && !isUuid(selectedId)) notFound()
  const status = ['active', 'invited', 'suspended'].includes(pickString(sp.status) ?? '')
    ? pickString(sp.status)
    : undefined
  const tab = tabs.find((value) => value === pickString(sp.tab)) ?? 'Overview'
  const tenantWide = assignedPropertyIds(ctx) === null
  const data = await ctx.db(async (tx) => {
    const visibility = accountVisibilityWhere(ctx, tx)
    const where = and(
      visibility,
      status ? eq(tenantUsers.status, status as 'active' | 'invited' | 'suspended') : undefined,
      list.q
        ? or(
            ilike(users.name, `%${list.q}%`),
            ilike(users.email, `%${list.q}%`),
            ilike(tenantUsers.displayName, `%${list.q}%`),
          )
        : undefined,
    )
    const fields = {
      id: tenantUsers.id,
      name: users.name,
      displayName: tenantUsers.displayName,
      email: users.email,
      status: tenantUsers.status,
      joinedAt: tenantUsers.joinedAt,
      isSuperAdmin: users.isSuperAdmin,
    }
    const [rows, totals] = await Promise.all([
      tx
        .select(fields)
        .from(tenantUsers)
        .innerJoin(users, eq(users.id, tenantUsers.userId))
        .where(where)
        .orderBy(asc(users.name), asc(tenantUsers.id))
        .limit(list.perPage)
        .offset((list.page - 1) * list.perPage),
      tx
        .select({ total: count() })
        .from(tenantUsers)
        .innerJoin(users, eq(users.id, tenantUsers.userId))
        .where(where),
    ])
    const selected = selectedId
      ? (
          await tx
            .select(fields)
            .from(tenantUsers)
            .innerJoin(users, eq(users.id, tenantUsers.userId))
            .where(and(visibility, eq(tenantUsers.id, selectedId)))
            .limit(1)
        )[0]
      : rows[0]
    const assignments = selected
      ? await tx
          .select({
            name: roles.name,
            permissions: roles.permissions,
            scope: roleAssignments.scope,
          })
          .from(roleAssignments)
          .innerJoin(
            roles,
            and(eq(roles.id, roleAssignments.roleId), eq(roles.tenantId, ctx.tenantId)),
          )
          .where(
            and(
              eq(roleAssignments.tenantId, ctx.tenantId),
              eq(roleAssignments.tenantUserId, selected.id),
            ),
          )
          .orderBy(asc(roles.name))
      : []
    const overrides = selected
      ? await tx
          .select({
            permission: userPermissionOverrides.permission,
            effect: userPermissionOverrides.effect,
          })
          .from(userPermissionOverrides)
          .where(
            and(
              eq(userPermissionOverrides.tenantId, ctx.tenantId),
              eq(userPermissionOverrides.tenantUserId, selected.id),
            ),
          )
      : []
    const properties = selected
      ? await tx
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
      : []
    return {
      rows,
      total: Number(totals[0]?.total ?? 0),
      selected,
      assignments,
      overrides,
      properties,
    }
  })
  if (selectedId && !data.selected) notFound()
  const member = data.selected
  const activityParams = parseListParams(
    { q: sp.activityQ, page: sp.activityPage },
    { sort: 'date', allowedSorts: ['date'], perPage: 10 },
  )
  // Tenant membership audit summaries can contain other-property information.
  // Do not expose those summaries through this property-limited view.
  const activity =
    member && tab === 'Activity' && tenantWide
      ? await activityPageForEntity(ctx, 'tenant_user', member.id, { ...activityParams })
      : null
  const accessProperties = data.properties.filter((property) =>
    data.assignments.some(
      ({ scope }) =>
        scope.type === 'tenant' ||
        (scope.type === 'properties' && scope.propertyIds.includes(property.id)),
    ),
  )
  const permissions = [
    ...new Set([
      ...data.assignments.flatMap((role) => role.permissions),
      ...data.overrides.map((override) => override.permission),
    ]),
  ].sort()
  const detailHref = (value: string) =>
    mergeHref(basePath, sp, { user: member?.id, tab: value, activityPage: undefined })
  return (
    <PageContainer>
      <div className="space-y-4">
        <PageHeader
          className="[&_h1]:text-xl [&_h1]:text-blue-950 dark:[&_h1]:text-blue-100"
          title="User Accounts"
          description="Manage platform access and permissions within People."
        />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <Card className="min-w-0">
            <CardContent className="space-y-4 p-4">
              <SearchInput placeholder="Search by name or email…" />
              <FilterChips
                basePath={basePath}
                currentParams={sp}
                paramKey="status"
                label="Status"
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'invited', label: 'Invited' },
                  { value: 'suspended', label: 'Suspended' },
                ]}
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-slate-50 text-xs text-blue-950 dark:bg-slate-800 dark:text-blue-100">
                    <tr>
                      <th className="p-3">Name</th>
                      <th className="p-3">Email</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-b ${row.id === member?.id ? 'bg-orange-50 dark:bg-orange-950/30' : ''}`}
                      >
                        <td className="p-3">
                          <Link
                            aria-current={row.id === member?.id ? 'true' : undefined}
                            className="font-medium text-blue-950 dark:text-blue-100"
                            href={mergeHref(basePath, sp, {
                              user: row.id,
                              activityPage: undefined,
                            })}
                          >
                            {row.displayName ?? row.name}
                          </Link>
                        </td>
                        <td className="p-3 break-all">{row.email}</td>
                        <td className="p-3">
                          <Badge variant={row.status === 'active' ? 'success' : 'secondary'}>
                            {row.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.rows.length && (
                <p className="text-sm text-slate-500">
                  No accounts match your filters and access scope.
                </p>
              )}
              <Pagination
                basePath={basePath}
                currentParams={sp}
                total={data.total}
                page={list.page}
                perPage={list.perPage}
              />
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardContent className="space-y-4 p-4">
              {member ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-blue-950 dark:text-blue-100">
                        {member.displayName ?? member.name}
                      </h2>
                      <p className="text-sm break-all text-slate-500">{member.email}</p>
                    </div>
                    <Badge variant={member.status === 'active' ? 'success' : 'secondary'}>
                      {member.status}
                    </Badge>
                  </div>
                  <nav
                    aria-label="User account details"
                    className="flex flex-wrap gap-3 border-b text-sm"
                  >
                    {tabs.map((value) => (
                      <Link
                        key={value}
                        href={detailHref(value)}
                        aria-current={tab === value ? 'page' : undefined}
                        className={`border-b-2 py-2 ${tab === value ? 'border-[#f46d63] text-blue-950 dark:text-blue-100' : 'border-transparent text-slate-500'}`}
                      >
                        {value}
                      </Link>
                    ))}
                  </nav>
                  {tab === 'Overview' && (
                    <dl className="grid gap-4 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-slate-500">Full name</dt>
                        <dd>{member.name}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Email</dt>
                        <dd className="break-all">{member.email}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Status</dt>
                        <dd>{member.status}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Joined</dt>
                        <dd>
                          {member.joinedAt?.toLocaleDateString(ctx.locale, {
                            timeZone: ctx.timezone,
                          }) ?? 'Not joined'}
                        </dd>
                      </div>
                    </dl>
                  )}
                  {tab === 'Roles & Permissions' && (
                    <div className="space-y-3 text-sm">
                      <h3 className="font-medium">Assigned roles</h3>
                      <p>
                        {data.assignments.map((role) => role.name).join(', ') ||
                          'No assigned roles'}
                      </p>
                      <details>
                        <summary className="cursor-pointer">
                          Permission grants and overrides ({permissions.length})
                        </summary>
                        <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
                          {permissions.map((permission) => (
                            <li key={permission} className="break-all">
                              {permission}{' '}
                              <span className="text-slate-500">
                                {data.overrides.find(
                                  (override) => override.permission === permission,
                                )?.effect ?? 'role grant'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                      <p className="text-xs text-slate-500">
                        Existing role scopes and overrides continue to govern access. This page does
                        not change permissions.
                      </p>
                    </div>
                  )}
                  {tab === 'Properties' && (
                    <div className="space-y-2 text-sm">
                      <h3 className="font-medium">Property access from assigned roles</h3>
                      {accessProperties.length ? (
                        <ul className="space-y-2">
                          {accessProperties.map((property) => (
                            <li key={property.id} className="rounded-md border p-3">
                              {property.name}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>No visible property access is granted by this account’s roles.</p>
                      )}
                      <p className="text-xs text-slate-500">
                        Only properties within your own access scope are shown. Employment
                        assignments are managed on the person’s profile.
                      </p>
                    </div>
                  )}
                  {tab === 'Activity' &&
                    (activity ? (
                      <div className="space-y-3">
                        <form>
                          <input type="hidden" name="user" value={member.id} />
                          <input type="hidden" name="tab" value="Activity" />
                          <label className="text-sm">
                            Search activity
                            <input
                              className="mt-1 w-full rounded-md border p-2"
                              name="activityQ"
                              defaultValue={activityParams.q}
                            />
                          </label>
                          <Button variant="outline" size="sm" type="submit">
                            Search
                          </Button>
                        </form>
                        <ActivityFeed
                          entries={activity.rows}
                          timeZone={ctx.timezone}
                          locale={ctx.locale}
                        />
                        <Pagination
                          basePath={basePath}
                          currentParams={sp}
                          total={activity.filteredTotal}
                          page={activityParams.page}
                          perPage={10}
                          pageParamKey="activityPage"
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">
                        Account-wide audit history requires a tenant-wide administrator because it
                        may include other properties.
                      </p>
                    ))}
                  {tenantWide && (ctx.isSuperAdmin || !member.isSuperAdmin) ? (
                    <Button asChild variant="outline">
                      <Link href={`/admin/users/${member.id}?tab=roles`}>Manage Permissions</Link>
                    </Button>
                  ) : (
                    <>
                      <Button variant="outline" disabled>
                        Manage Permissions
                      </Button>
                      <p className="text-xs text-slate-500">
                        Permission changes require the existing tenant-wide administration workflow.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Select an account to view its details.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  )
}
