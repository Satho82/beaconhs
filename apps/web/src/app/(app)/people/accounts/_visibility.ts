import { and, eq, exists, isNull, or, sql } from 'drizzle-orm'
import { people, tenantUsers } from '@beaconhs/db/schema'
import type { Database } from '@beaconhs/db'
import { assignedPropertyIds, type RequestContext } from '@beaconhs/tenant'
import { workforceFilters } from '../_lib/directory-filters'

// Membership RLS is tenant-bound, not property-bound. Narrow this People view
// through positively assigned, RLS-visible people before reading global identity.
export function accountVisibilityWhere(ctx: RequestContext, tx: Database) {
  const properties = assignedPropertyIds(ctx)
  return and(
    eq(tenantUsers.tenantId, ctx.tenantId),
    properties === null
      ? undefined
      : properties.length === 0
        ? sql`false`
        : exists(
            tx
              .select({ id: people.id })
              .from(people)
              .where(
                and(
                  eq(people.tenantId, ctx.tenantId),
                  eq(people.userId, tenantUsers.userId),
                  isNull(people.deletedAt),
                  or(...properties.map((property) => and(...workforceFilters({ property })))),
                ),
              ),
          ),
  )
}
