import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RequestContext } from '@beaconhs/tenant'

const audit = vi.fn()
vi.mock('@/lib/module-entitlements/server', () => ({ assertTenantModuleEntitled: vi.fn() }))
vi.mock('@/lib/audit', () => ({ recordAuditInTransaction: (...args: unknown[]) => audit(...args) }))
vi.mock('@/lib/hospitality/property-access', () => ({ assertCanAccessProperty: vi.fn() }))
vi.mock('@beaconhs/tenant', () => ({ assertCan: vi.fn() }))

import { updateMaintenanceIssue } from './maintenance'

describe('maintenance activity writes', () => {
  beforeEach(() => audit.mockReset())

  function fixture() {
    let persisted = { status: 'reported', priority: 'low', resolutionNotes: null as string | null }
    const current = {
      ...persisted,
      assignedToTenantUserId: null,
      completedAt: null,
      completedByTenantUserId: null,
      reference: 'MI-1',
    }
    let staged = persisted
    const select = {
      from: () => select,
      innerJoin: () => select,
      where: () => select,
      for: () => select,
      limit: async () => [{ issue: current, propertyId: 'property' }],
    }
    const tx = {
      select: () => select,
      update: () => ({
        set: (value: typeof persisted) => ({
          where: () => ({
            returning: async () => {
              staged = {
                status: value.status,
                priority: value.priority,
                resolutionNotes: value.resolutionNotes,
              }
              return [{ ...current, ...staged }]
            },
          }),
        }),
      }),
    }
    const ctx = {
      tenantId: 'tenant',
      userId: 'user',
      membership: { id: 'member', displayName: 'Alex' },
      db: async (fn: (transaction: typeof tx) => Promise<unknown>) => {
        const result = await fn(tx)
        persisted = staged
        return result
      },
    } as unknown as RequestContext
    return { ctx, tx, persisted: () => persisted }
  }

  it('records before and after values with the actor in the same transaction', async () => {
    const f = fixture()
    await updateMaintenanceIssue(f.ctx, 'issue', 'high', 'acknowledged', '')
    expect(f.persisted()).toMatchObject({ status: 'acknowledged', priority: 'high' })
    expect(audit).toHaveBeenCalledWith(
      f.tx,
      f.ctx,
      expect.objectContaining({
        before: expect.objectContaining({ status: 'reported', priority: 'low' }),
        after: expect.objectContaining({ status: 'acknowledged', priority: 'high' }),
        metadata: { actorName: 'Alex' },
      }),
    )
  })

  it('completes a newly reported job and records the resolution', async () => {
    const f = fixture()
    await updateMaintenanceIssue(f.ctx, 'issue', 'high', 'completed', 'Repaired')
    expect(f.persisted()).toMatchObject({ status: 'completed', resolutionNotes: 'Repaired' })
    expect(audit).toHaveBeenCalledWith(
      f.tx,
      f.ctx,
      expect.objectContaining({
        after: expect.objectContaining({ status: 'completed', resolutionNotes: 'Repaired' }),
      }),
    )
  })

  it('requires resolution notes before completion', async () => {
    const f = fixture()
    await expect(updateMaintenanceIssue(f.ctx, 'issue', 'high', 'completed', '')).rejects.toThrow(
      'Resolution notes',
    )
    expect(f.persisted().status).toBe('reported')
  })

  it('propagates audit failure so the transaction rolls back the job change', async () => {
    const f = fixture()
    audit.mockRejectedValueOnce(new Error('audit unavailable'))
    await expect(
      updateMaintenanceIssue(f.ctx, 'issue', 'high', 'acknowledged', ''),
    ).rejects.toThrow('audit unavailable')
    expect(f.persisted()).toMatchObject({ status: 'reported', priority: 'low' })
  })
})
