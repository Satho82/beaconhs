import { describe, expect, it } from 'vitest'
import { BUILTIN_ROLES, PERMISSION_CATALOGUE } from './schema/iam'

describe('compliance planner permissions', () => {
  it('exposes management as an explicit permission', () => {
    expect(PERMISSION_CATALOGUE).toContain('compliance.planner.manage')
  })
  it('grants built-in managers and administrators access, but not frontline roles', () => {
    expect(BUILTIN_ROLES.safety_manager?.permissions).toContain('compliance.planner.manage')
    expect(BUILTIN_ROLES.tenant_admin?.permissions).toContain('compliance.planner.manage')
    expect(BUILTIN_ROLES.worker?.permissions).not.toContain('compliance.planner.manage')
    expect(BUILTIN_ROLES.foreman?.permissions).not.toContain('compliance.planner.manage')
  })
})
