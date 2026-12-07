import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('People UI correction boundaries', () => {
  it('uses the same responsive, equal-height employment fields on create and edit', () => {
    expect(read('./new/page.tsx')).toContain('<EmploymentFields')
    expect(read('./[id]/_workforce-panel.tsx')).toContain('<EmploymentFields')
    const fields = read('./_components/employment-fields.tsx')
    expect(fields).toContain('grid-cols-1 gap-3 sm:grid-cols-3')
    expect(fields.match(/flex flex-col gap-1/g)).toHaveLength(3)
    expect(fields.match(/className="h-10 rounded-md"/g)).toHaveLength(4)
    expect(fields).toContain("required={kind === 'contractor'}")
  })
  it('removes badge controls without removing status badges or backend routes', () => {
    const profile = read('./[id]/page.tsx')
    expect(profile).not.toMatch(
      /renderPersonBadgePreview|CredentialFlipCard|DirectPrintButton|\/badge/,
    )
    expect(profile).toContain('<Badge variant=')
    expect(read('../../../lib/module-admin/registry.ts')).not.toContain('/people/badges/design')
    expect(read('./[id]/badge/route.ts')).toBeTruthy()
  })
  it('keeps account reads behind the existing permission and scoped membership predicate', () => {
    const accounts = read('./accounts/page.tsx')
    expect(accounts).toContain("can(ctx, 'admin.users.manage')")
    expect(accounts).toContain('accountVisibilityWhere(ctx, tx)')
    expect(accounts).toContain('and(visibility, eq(tenantUsers.id, selectedId))')
    expect(accounts).toContain("const basePath = '/people/accounts'")
    expect(accounts).not.toMatch(/\.insert\(|\.update\(|\.delete\(/)
    expect(accounts).toContain('tenantWide && (ctx.isSuperAdmin || !member.isSuperAdmin)')
  })
})
