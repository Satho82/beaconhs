import { and, eq } from 'drizzle-orm'
import { userDashboardLayouts } from '@beaconhs/db/schema'
import type { RequestContext } from '@beaconhs/tenant'

export async function readOperationsPreferences(ctx: RequestContext) {
  if (!ctx.membership) return undefined
  return ctx.db(async (tx) => {
    const [row] = await tx
      .select({ layout: userDashboardLayouts.layout })
      .from(userDashboardLayouts)
      .where(
        and(
          eq(userDashboardLayouts.tenantId, ctx.tenantId),
          eq(userDashboardLayouts.userId, ctx.userId),
        ),
      )
      .limit(1)
    return row?.layout.operationsWidgets
  })
}
