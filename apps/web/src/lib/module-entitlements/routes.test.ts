import { describe, expect, it } from 'vitest'
import { moduleEntitlementForApiEntity, moduleEntitlementForPath } from './routes'

describe('module route ownership', () => {
  it('guards sidebar route descendants and hospitality submodules', () => {
    expect(moduleEntitlementForPath('/hospitality/handover')).toBe('core.handover')
    expect(moduleEntitlementForPath('/approvals')).toBe('approvals')
    expect(moduleEntitlementForPath('/incidents/123')).toBe('core.incidents')
    expect(moduleEntitlementForPath('/hospitality/maintenance/123')).toBe('hospitality.maintenance')
    expect(moduleEntitlementForPath('/hospitality/properties/123/diary')).toBe('hospitality.diary')
  })

  it('leaves the platform control plane available', () => {
    expect(moduleEntitlementForPath('/platform/tenants')).toBeUndefined()
    expect(moduleEntitlementForPath('/account')).toBeUndefined()
  })

  it('maps public API entities to their owning module', () => {
    expect(moduleEntitlementForApiEntity('incidents')).toBe('core.incidents')
    expect(moduleEntitlementForApiEntity('equipment_items')).toBe('core.assets-reminders')
  })
})
