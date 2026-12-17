import type { NextRequest } from 'next/server'
import { and, desc, eq, ilike, isNull, or } from 'drizzle-orm'
import {
  hospitalityBuildings,
  hospitalityFloors,
  hospitalityProperties,
  hospitalityRooms,
  maintenanceIssues,
} from '@beaconhs/db/schema'
import { can } from '@beaconhs/tenant'
import { requireExportContext } from '@/lib/auth'
import { recordAudit } from '@/lib/audit'
import {
  CSV_EXPORT_QUERY_LIMIT,
  csvExportOverflowResponse,
  csvFilename,
  csvResponse,
} from '@/lib/csv'
import { MAINTENANCE_STATUSES, type MaintenanceStatus } from '@/lib/hospitality/maintenance'
import { parseListParams, pickString } from '@/lib/list-params'
import { assertTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { hospitalityPropertyWhere } from '@/lib/hospitality/property-access'
import { resolveHospitalityPropertyContext } from '@/lib/hospitality/property-context'
import { isRouterPrefetch } from '@/lib/router-prefetch'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  if (isRouterPrefetch(req)) return new Response(null, { status: 204 })
  const search = Object.fromEntries(new URL(req.url).searchParams.entries())
  const params = parseListParams(search, {
    sort: 'created',
    dir: 'desc',
    allowedSorts: ['created'] as const,
  })
  const rawStatus = pickString(search.status)
  const status = MAINTENANCE_STATUSES.includes(rawStatus as MaintenanceStatus)
    ? (rawStatus as MaintenanceStatus)
    : undefined
  const ctx = await requireExportContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.maintenance')
  if (!can(ctx, 'maintenance.read')) return Response.json({ error: 'Not found' }, { status: 404 })
  const propertyContext = await resolveHospitalityPropertyContext(ctx)
  const where = and(
    eq(maintenanceIssues.tenantId, ctx.tenantId),
    isNull(maintenanceIssues.deletedAt),
    isNull(hospitalityRooms.deletedAt),
    isNull(hospitalityFloors.deletedAt),
    isNull(hospitalityBuildings.deletedAt),
    isNull(hospitalityProperties.deletedAt),
    hospitalityPropertyWhere(ctx, hospitalityProperties.id),
    propertyContext.activePropertyId
      ? eq(hospitalityProperties.id, propertyContext.activePropertyId)
      : undefined,
    status ? eq(maintenanceIssues.status, status) : undefined,
    params.q
      ? or(
          ilike(maintenanceIssues.reference, `%${params.q}%`),
          ilike(maintenanceIssues.summary, `%${params.q}%`),
          ilike(hospitalityRooms.code, `%${params.q}%`),
          ilike(hospitalityProperties.name, `%${params.q}%`),
        )
      : undefined,
  )
  const rows = await ctx.db(async (tx) => {
    const base = tx
      .select({
        issue: maintenanceIssues,
        roomCode: hospitalityRooms.code,
        roomName: hospitalityRooms.name,
        propertyName: hospitalityProperties.name,
      })
      .from(maintenanceIssues)
      .innerJoin(
        hospitalityRooms,
        and(
          eq(hospitalityRooms.tenantId, maintenanceIssues.tenantId),
          eq(hospitalityRooms.id, maintenanceIssues.roomId),
        ),
      )
      .innerJoin(
        hospitalityFloors,
        and(
          eq(hospitalityFloors.tenantId, hospitalityRooms.tenantId),
          eq(hospitalityFloors.id, hospitalityRooms.floorId),
        ),
      )
      .innerJoin(
        hospitalityBuildings,
        and(
          eq(hospitalityBuildings.tenantId, hospitalityFloors.tenantId),
          eq(hospitalityBuildings.id, hospitalityFloors.buildingId),
        ),
      )
      .innerJoin(
        hospitalityProperties,
        and(
          eq(hospitalityProperties.tenantId, hospitalityBuildings.tenantId),
          eq(hospitalityProperties.id, hospitalityBuildings.propertyId),
        ),
      )
    return base
      .where(where)
      .orderBy(desc(maintenanceIssues.createdAt), desc(maintenanceIssues.id))
      .limit(CSV_EXPORT_QUERY_LIMIT)
  })
  const overflow = csvExportOverflowResponse(rows.length)
  if (overflow) return overflow
  await recordAudit(ctx, {
    entityType: 'maintenance_issue',
    action: 'export',
    summary: `Exported ${rows.length} maintenance issues to CSV`,
    metadata: { format: 'csv', filters: { q: params.q ?? null, status: status ?? null } },
  })
  return csvResponse({
    filename: csvFilename('maintenance'),
    headers: [
      'Reference',
      'Issue',
      'Description',
      'Property',
      'Room',
      'Priority',
      'Status',
      'Created',
    ],
    rows: rows.map(({ issue, roomCode, roomName, propertyName }) => [
      issue.reference,
      issue.summary,
      issue.description,
      propertyName,
      roomName || roomCode,
      issue.priority,
      issue.status,
      issue.createdAt.toISOString(),
    ]),
  })
}
