import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RequestContext } from '@beaconhs/tenant'

const audit = vi.fn()
const permission = vi.fn()
const property = vi.fn()
vi.mock('@/lib/module-entitlements/server', () => ({ assertTenantModuleEntitled: vi.fn() }))
vi.mock('@/lib/audit', () => ({ recordAuditInTransaction: (...args: unknown[]) => audit(...args) }))
vi.mock('@/lib/hospitality/property-access', () => ({
  assertCanAccessProperty: (...args: unknown[]) => property(...args),
}))
vi.mock('@beaconhs/tenant', () => ({ assertCan: (...args: unknown[]) => permission(...args) }))

import { deleteMaintenanceIssue } from './maintenance'

function fixture() {
  let deleted = false
  let staged = false
  const issue = { reference: 'MI-1', status: 'reported', priority: 'high', summary: 'Leak' }
  const query = {
    from: () => query,
    innerJoin: () => query,
    where: () => query,
    for: () => query,
    limit: async () => [{ issue, propertyId: 'property' }],
  }
  const tx = {
    select: () => query,
    update: () => ({
      set: (value: { deletedAt: Date }) => ({
        where: () => ({
          returning: async () => {
            staged = value.deletedAt instanceof Date
            return [issue]
          },
        }),
      }),
    }),
  }
  const ctx = {
    tenantId: 'tenant',
    userId: 'user',
    membership: { id: 'member', displayName: 'Alex' },
    db: async (fn: (t: typeof tx) => Promise<unknown>) => {
      const result = await fn(tx)
      deleted = staged
      return result
    },
  } as unknown as RequestContext
  return { ctx, tx, isDeleted: () => deleted }
}
describe('maintenance deletion', () => {
  beforeEach(() => {
    audit.mockReset()
    permission.mockReset()
    property.mockReset()
  })
  it('requires delete permission and records the actor and deletion atomically', async () => {
    const f = fixture()
    await deleteMaintenanceIssue(f.ctx, 'issue')
    expect(permission).toHaveBeenCalledWith(f.ctx, 'maintenance.delete')
    expect(property).toHaveBeenCalledWith(f.ctx, 'property')
    expect(f.isDeleted()).toBe(true)
    expect(audit).toHaveBeenCalledWith(
      f.tx,
      f.ctx,
      expect.objectContaining({
        action: 'delete',
        entityId: 'issue',
        metadata: { actorName: 'Alex', propertyId: 'property' },
      }),
    )
  })
  it('does not delete when permission is denied', async () => {
    const f = fixture()
    permission.mockImplementationOnce(() => {
      throw new Error('forbidden')
    })
    await expect(deleteMaintenanceIssue(f.ctx, 'issue')).rejects.toThrow('forbidden')
    expect(f.isDeleted()).toBe(false)
    expect(audit).not.toHaveBeenCalled()
  })
  it('rolls back the deletion if audit recording fails', async () => {
    const f = fixture()
    audit.mockRejectedValueOnce(new Error('audit unavailable'))
    await expect(deleteMaintenanceIssue(f.ctx, 'issue')).rejects.toThrow('audit unavailable')
    expect(f.isDeleted()).toBe(false)
  })
  it('does not delete an issue outside the caller property scope', async () => {
    const f = fixture()
    property.mockImplementationOnce(() => {
      throw new Error('forbidden')
    })
    await expect(deleteMaintenanceIssue(f.ctx, 'issue')).rejects.toThrow('forbidden')
    expect(f.isDeleted()).toBe(false)
    expect(audit).not.toHaveBeenCalled()
  })
})
