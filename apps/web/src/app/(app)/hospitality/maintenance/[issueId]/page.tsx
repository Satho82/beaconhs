import { getGeneratedTranslations, getGeneratedValueTranslations } from '@/i18n/generated.server'
import { isUuid } from '@/lib/list-params'
import { and, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Badge, Button, Label, PageHeader, Select } from '@beaconhs/ui'
import {
  hospitalityBuildings,
  hospitalityFloors,
  hospitalityProperties,
  hospitalityRooms,
  attachments,
  maintenanceIssueAttachments,
  maintenanceIssues,
  tenantUsers,
  users,
  auditLog,
} from '@beaconhs/db/schema'
import { PhotoUploaderSection } from '@/components/photo-uploader-section'
import { RawImage } from '@/components/raw-image'
import { attachmentUrl } from '@/lib/attachment-url'
import { PageContainer } from '@/components/page-layout'
import { requireRequestContext } from '@/lib/auth'
import { canTransitionMaintenanceIssue, MAINTENANCE_STATUSES } from '@/lib/hospitality/maintenance'
import { assertTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { assertCan, can } from '@beaconhs/tenant'
import { updateMaintenanceIssueAction } from '../../properties/actions'
import { hospitalityPropertyWhere } from '@/lib/hospitality/property-access'
import { attachMaintenanceEvidenceAction } from './actions'
import { DeleteIssueButton } from './delete-issue-button'
import { UpdateWorkForm } from './update-work-form'
import { Pagination } from '@/components/pagination'
import { pickString } from '@/lib/list-params'

export default async function IssuePage({
  params,
  searchParams,
}: {
  params: Promise<{ issueId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [translateHospitality, translateValue] = await Promise.all([
    getGeneratedTranslations(),
    getGeneratedValueTranslations(),
  ])
  const { issueId } = await params
  const search = await searchParams
  const historySearch = (pickString(search.historySearch) ?? '').trim().slice(0, 100)
  const historyPage = Math.max(
    1,
    Math.min(100000, Number.parseInt(pickString(search.historyPage) ?? '', 10) || 1),
  )
  const historyPerPage = 20
  if (!isUuid(issueId)) notFound()
  const ctx = await requireRequestContext()
  await assertTenantModuleEntitled(ctx, 'hospitality.maintenance')
  assertCan(ctx, 'maintenance.read')
  const data = await ctx.db(async (tx) => {
    const [row] = await tx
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
      .where(
        and(
          eq(maintenanceIssues.tenantId, ctx.tenantId),
          eq(maintenanceIssues.id, issueId),
          isNull(maintenanceIssues.deletedAt),
          hospitalityPropertyWhere(ctx, hospitalityProperties.id),
        ),
      )
      .limit(1)
    const members = await tx
      .select({ id: tenantUsers.id, name: tenantUsers.displayName, email: users.email })
      .from(tenantUsers)
      .innerJoin(users, eq(users.id, tenantUsers.userId))
      .where(and(eq(tenantUsers.tenantId, ctx.tenantId), eq(tenantUsers.status, 'active')))
      .limit(250)
    const evidence = await tx
      .select({
        id: maintenanceIssueAttachments.id,
        stage: maintenanceIssueAttachments.stage,
        source: maintenanceIssueAttachments.source,
        description: maintenanceIssueAttachments.description,
        createdAt: maintenanceIssueAttachments.createdAt,
        attachmentId: attachments.id,
        filename: attachments.filename,
        contentType: attachments.contentType,
      })
      .from(maintenanceIssueAttachments)
      .innerJoin(
        attachments,
        and(
          eq(attachments.tenantId, maintenanceIssueAttachments.tenantId),
          eq(attachments.id, maintenanceIssueAttachments.attachmentId),
        ),
      )
      .where(
        and(
          eq(maintenanceIssueAttachments.tenantId, ctx.tenantId),
          eq(maintenanceIssueAttachments.issueId, issueId),
        ),
      )
      .orderBy(maintenanceIssueAttachments.createdAt)
    return { row, members, evidence }
  })
  if (!data.row) notFound()
  const history = await ctx.db(async (tx) => {
    const where = and(
      eq(auditLog.tenantId, ctx.tenantId),
      eq(auditLog.entityType, 'maintenance_issue'),
      eq(auditLog.entityId, issueId),
      historySearch
        ? or(
            ilike(auditLog.summary, `%${historySearch}%`),
            ilike(users.name, `%${historySearch}%`),
            ilike(sql<string>`${auditLog.metadata}->>'actorName'`, `%${historySearch}%`),
          )
        : undefined,
    )
    const rows = await tx
      .select({
        id: auditLog.id,
        action: auditLog.action,
        summary: auditLog.summary,
        before: auditLog.before,
        after: auditLog.after,
        metadata: auditLog.metadata,
        occurredAt: auditLog.occurredAt,
        actor: users.name,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorUserId))
      .where(where)
      .orderBy(desc(auditLog.occurredAt), desc(auditLog.id))
      .limit(historyPerPage)
      .offset((historyPage - 1) * historyPerPage)
    const [total] = await tx
      .select({ value: count() })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorUserId))
      .where(where)
    return { rows, total: total?.value ?? 0 }
  })
  const { issue: r } = data.row
  const selectedStatus =
    r.status === 'triaged' ? 'assigned' : r.status === 'work_ordered' ? 'in_progress' : r.status
  const assignee = data.members.find((member) => member.id === r.assignedToTenantUserId)
  return (
    <PageContainer>
      <PageHeader
        title={r.summary}
        description={r.reference}
        actions={
          <div className="flex gap-2">
            {can(ctx, 'maintenance.delete') && <DeleteIssueButton issueId={r.id} />}
            <Button asChild variant="outline">
              <Link href="/hospitality/maintenance">{translateValue('Back to queue')}</Link>
            </Button>
          </div>
        }
      />
      <section className="mt-4 grid gap-3 rounded-lg border p-4 break-words sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-muted-foreground text-sm">{translateValue('Status')}</p>
          <Badge variant="secondary">{translateValue(r.status.replaceAll('_', ' '))}</Badge>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">{translateValue('Priority')}</p>
          <Badge
            variant={r.priority === 'critical' || r.priority === 'high' ? 'destructive' : 'outline'}
          >
            {translateValue(r.priority)}
          </Badge>
        </div>
        <div className="sm:col-span-2">
          <p className="text-muted-foreground text-sm">{translateValue('Assigned to')}</p>
          <p>
            {assignee?.name ||
              assignee?.email ||
              translateValue(
                r.assignedToTenantUserId ? 'Assigned member unavailable' : 'Unassigned',
              )}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">{translateValue('Location')}</p>
          <p>
            {data.row.propertyName} · {translateValue('Room')}{' '}
            {data.row.roomName || data.row.roomCode}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground text-sm">{translateValue('Reported via')}</p>
          <p>{translateValue(r.source.replaceAll('_', ' '))}</p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-muted-foreground text-sm">{translateValue('Details')}</p>
          <p className="break-words whitespace-pre-wrap">
            {r.description || translateValue('No description supplied.')}
          </p>
        </div>
        {r.source === 'guest_qr' && (r.guestName || r.guestContact) && (
          <div className="sm:col-span-2">
            <p className="text-muted-foreground text-sm">{translateValue('Guest follow-up')}</p>
            <p>
              {[r.guestName, r.guestContactConsent ? r.guestContact : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        )}
      </section>
      {can(ctx, 'maintenance.update') && (
        <UpdateWorkForm
          action={updateMaintenanceIssueAction}
          missingNotesMessage={translateValue(
            'Resolution notes are required when marking an issue completed or closed.',
          )}
          missingAssigneeMessage={translateValue('Choose an assignee first')}
        >
          {search.error === 'resolution_required' && (
            <p
              role="alert"
              className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 sm:col-span-2"
            >
              {translateValue(
                'Resolution notes are required when marking an issue completed or closed.',
              )}
            </p>
          )}
          {search.error === 'assignee_required' && (
            <p
              role="alert"
              className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 sm:col-span-2"
            >
              {translateValue('Choose an assignee first')}
            </p>
          )}
          <h2 className="font-semibold sm:col-span-2">{translateValue('Update work')}</h2>
          <input type="hidden" name="issueId" value={r.id} />
          <Label>
            {translateHospitality('m_00f0e2904a371c')}
            <Select name="priority" defaultValue={r.priority}>
              {['low', 'medium', 'high', 'critical'].map((priority) => (
                <option key={priority} value={priority}>
                  {translateValue(priority)}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            {translateHospitality('m_0b9da892d6faf0')}
            <Select name="status" defaultValue={selectedStatus}>
              {MAINTENANCE_STATUSES.filter((status) =>
                canTransitionMaintenanceIssue(r.status, status),
              ).map((status) => (
                <option key={status} value={status}>
                  {translateValue(status.replaceAll('_', ' '))}
                </option>
              ))}
            </Select>
          </Label>
          <Label>
            {translateHospitality('m_03a84b76ec2cd1')}
            <Select name="assignee" defaultValue={r.assignedToTenantUserId ?? ''}>
              <option value="">{translateValue('Unassigned')}</option>
              {data.members.map((member) => (
                <option value={member.id} key={member.id}>
                  {member.name || member.email}
                </option>
              ))}
            </Select>
          </Label>
          <Label className="sm:col-span-2">
            {translateHospitality('m_0686fdc3ff30ad')}
            <textarea
              name="resolutionNotes"
              rows={4}
              maxLength={2000}
              defaultValue={r.resolutionNotes ?? ''}
              className="bg-background mt-1 w-full rounded-md border px-3 py-2"
            />
            <span className="text-muted-foreground text-xs">
              {translateValue(
                'Resolution notes are required when marking an issue completed or closed.',
              )}
            </span>
          </Label>
          <Button type="submit" className="sm:col-span-2">
            {translateHospitality('m_0727c17a09623c')}
          </Button>
        </UpdateWorkForm>
      )}
      <section className="mt-4 space-y-4 rounded-lg border p-4">
        <div>
          <h2 className="font-semibold">{translateValue('Evidence')}</h2>
          <p className="text-muted-foreground text-sm">
            {translateValue('Reported, before-work, after-work and completion evidence.')}
          </p>
        </div>
        {(['reported', 'before_work', 'after_work', 'completion'] as const).map((stage) => {
          const items = data.evidence.filter((item) => item.stage === stage)
          return (
            <div key={stage} className="space-y-2">
              <h3 className="text-sm font-medium">{translateValue(stage.replaceAll('_', ' '))}</h3>
              {items.length ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => (
                    <a
                      key={item.id}
                      href={attachmentUrl(item.attachmentId)}
                      target="_blank"
                      rel="noreferrer"
                      className="overflow-hidden rounded-md border"
                    >
                      {item.contentType.startsWith('image/') ? (
                        <RawImage
                          src={attachmentUrl(item.attachmentId)}
                          alt={item.filename}
                          optimizationReason="authenticated"
                          className="h-36 w-full object-cover"
                        />
                      ) : null}
                      <span className="block p-2 text-xs break-words">
                        {item.filename} - {translateValue(item.source.replaceAll('_', ' '))} -{' '}
                        {item.createdAt.toLocaleString()}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {translateValue('No evidence yet.')}
                </p>
              )}
              {can(ctx, 'maintenance.update') ? (
                <PhotoUploaderSection
                  attachAction={attachMaintenanceEvidenceAction.bind(null, r.id, stage)}
                />
              ) : null}
            </div>
          )
        })}
      </section>
      <section className="mt-4 rounded-lg border p-4">
        <h2 className="font-semibold">{translateValue('Activity History')}</h2>
        <p className="text-muted-foreground text-sm">
          {translateValue(
            'Recorded activity is shown below. Earlier details may not be available.',
          )}
        </p>
        <form className="mt-3">
          <label>
            {translateValue('Search activity')}{' '}
            <input
              className="rounded border px-2 py-1"
              name="historySearch"
              defaultValue={historySearch}
            />
          </label>
          <button className="ml-2" type="submit">
            {translateValue('Search')}
          </button>
        </form>
        {history.rows.length === 0 ? (
          <p className="mt-3 text-sm">{translateValue('No recorded activity found.')}</p>
        ) : (
          <ol className="mt-3 divide-y">
            {history.rows.map((entry) => {
              const actor =
                typeof entry.metadata.actorName === 'string'
                  ? entry.metadata.actorName
                  : entry.actor || 'Unknown'
              const keys = [
                ...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})]),
              ]
              const changes = keys.filter(
                (key) => JSON.stringify(entry.before?.[key]) !== JSON.stringify(entry.after?.[key]),
              )
              const value = (v: unknown) =>
                v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)
              return (
                <li key={entry.id} className="py-3 text-sm break-words">
                  <p className="font-medium">{entry.summary || entry.action}</p>
                  <p className="text-muted-foreground">
                    {actor} ·{' '}
                    {entry.occurredAt.toLocaleString(ctx.locale, { timeZone: ctx.timezone })}
                  </p>
                  {changes.map((key) => (
                    <p key={key}>
                      {key}: {value(entry.before?.[key])} → {value(entry.after?.[key])}
                    </p>
                  ))}
                </li>
              )
            })}
          </ol>
        )}
        <Pagination
          basePath={`/hospitality/maintenance/${issueId}`}
          currentParams={search}
          total={history.total}
          page={historyPage}
          perPage={historyPerPage}
          pageParamKey="historyPage"
        />
      </section>
      <section className="mt-4 rounded-lg border p-4 break-words">
        <h2 className="font-semibold">{translateValue('Resolution and record history')}</h2>
        <p className="mt-2 whitespace-pre-wrap">
          {r.resolutionNotes || translateValue('No resolution recorded.')}
        </p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">{translateValue('Reported')}</dt>
            <dd>{r.createdAt.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{translateValue('Last updated')}</dt>
            <dd>{r.updatedAt.toLocaleString()}</dd>
          </div>
          {r.completedAt && (
            <div>
              <dt className="text-muted-foreground">{translateValue('Completed')}</dt>
              <dd>{r.completedAt.toLocaleString()}</dd>
            </div>
          )}
        </dl>
      </section>
    </PageContainer>
  )
}
