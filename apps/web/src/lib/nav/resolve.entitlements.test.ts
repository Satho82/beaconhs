import { describe, expect, it } from 'vitest'
import { isNavModuleEntitled, moduleEntitlementForNav } from './entitlements'
import { NAV_MODULES } from './registry'

describe('module entitlement navigation filter', () => {
  it('does not restore hospitality from a tenant navigation preference when its module is disabled', () => {
    expect(isNavModuleEntitled('hospitality', new Set())).toBe(false)
    expect(isNavModuleEntitled('hospitality', new Set(['hospitality.properties']))).toBe(true)
  })

  it('maps every sidebar entry to a platform-controlled entitlement', () => {
    for (const navModule of NAV_MODULES) {
      expect(moduleEntitlementForNav(navModule.key)).toBeDefined()
    }
  })
})
