import { buildDefaultNavConfig, NAV_MODULES } from './registry'
import { describe, expect, it } from 'vitest'
import { approvedNavigation, APPROVED_APPLICATION_GROUPS } from './approved-structure'
import type { SidebarNavGroup } from '@/components/sidebar-nav'
import { findActiveNavHref } from '@/components/sidebar-nav-active'
import type { ModuleKey } from '@/lib/module-entitlements/catalogue'
const item = (href: string) => ({ href, label: href, iconKey: 'grid' })
const source = (href: string): SidebarNavGroup[] => [{ label: 'Existing', items: [item(href)] }]
const flatten = (groups: SidebarNavGroup[]) =>
  groups.flatMap((g) => g.items.flatMap((i) => [i, ...(i.children ?? [])]))
describe('approved navigation boundaries', () => {
  it('retains the documented workspace groups including tenant administration', () => {
    expect(APPROVED_APPLICATION_GROUPS).toHaveLength(19)
    expect(APPROVED_APPLICATION_GROUPS).toContain('Approvals')
    expect(APPROVED_APPLICATION_GROUPS).toContain('Reporting')
    expect(APPROVED_APPLICATION_GROUPS).toContain('Reports')
    expect(APPROVED_APPLICATION_GROUPS).toContain('Tenant Settings')
  })
  it('shows Properties as its own link, independently of Diary & Tasks', () => {
    const groups = approvedNavigation(
      source('/hospitality/properties'),
      () => true,
      new Set(['hospitality.properties']),
    )
    expect(groups[0]?.items.find((entry) => entry.label === 'Properties')).toMatchObject({
      href: '/hospitality/properties',
    })
    expect(groups[0]?.items.find((entry) => entry.label === 'Diary & Tasks')).toBeUndefined()
    expect(
      approvedNavigation([], () => true, new Set())[0]?.items.find(
        (entry) => entry.label === 'Properties',
      ),
    ).toBeUndefined()
  })
  it('never restores a hidden module or creates unimplemented groups', () => {
    const result = flatten(approvedNavigation([], () => true, new Set()))
    expect(result).toEqual([])
  })
  it('filters retired HazID destinations from old tenant navigation links', () => {
    const groups = source('/hazard-assessments?drawer=new')
    const result = flatten(approvedNavigation(groups, () => true, new Set()))
    expect(result.some((entry) => entry.href.startsWith('/hazard-assessments'))).toBe(false)
  })
  it('checks permissions AND entitlements for every maintenance child', () => {
    const groups = source('/hospitality/maintenance')
    const allowed = new Set<ModuleKey>(['hospitality.maintenance'])
    expect(
      flatten(approvedNavigation(groups, () => false, allowed)).some(
        (i) => i.label === 'Report Issue',
      ),
    ).toBe(false)
    expect(
      flatten(approvedNavigation(groups, () => true, new Set())).some(
        (i) => i.label === 'Report Issue',
      ),
    ).toBe(false)
    expect(
      flatten(approvedNavigation(groups, () => true, allowed)).some(
        (i) => i.label === 'Report Issue',
      ),
    ).toBe(true)
  })
  it('does not restore retired tenant administration links from saved preferences', () => {
    const groups = source('/admin/settings')
    const result = flatten(
      approvedNavigation(groups, (p) => p === 'admin.settings.manage', new Set()),
    )
    expect(result).toEqual([])
  })
  it('does not expose the retired action-plan settings destination', () => {
    const result = flatten(approvedNavigation(source('/corrective-actions'), () => true, new Set()))
    expect(result.some((item) => item.href === '/corrective-actions/manage')).toBe(false)
  })
  it('uses only the resolved property and requires both sign-off entitlements', () => {
    const groups = source('/hospitality/properties')
    const allowed = new Set<ModuleKey>(['hospitality.properties', 'hospitality.diary'])
    expect(
      flatten(approvedNavigation(groups, () => true, allowed)).some((i) => i.label === 'Diary'),
    ).toBe(false)
    const result = flatten(approvedNavigation(groups, () => true, allowed, 'selected-property'))
    expect(result.find((i) => i.label === 'Diary')?.href).toBe(
      '/hospitality/properties/selected-property/diary',
    )
    expect(result.find((i) => i.label === 'Manager Sign-off')).toBeUndefined()
    allowed.add('hospitality.manager-signoff')
    expect(
      flatten(approvedNavigation(groups, () => true, allowed, 'selected-property')).find(
        (i) => i.label === 'Manager Sign-off',
      )?.href,
    ).toBe('/hospitality/properties/selected-property/signoff')
    expect(result.find((i) => i.label === 'Approvals')).toBeUndefined()
  })
  it('preserves custom links and pinned forms without mutating preferences', () => {
    const groups = [
      { label: 'My group', items: [item('/custom'), item('/apps/templates/abc/records')] },
    ]
    const before = structuredClone(groups)
    const result = approvedNavigation(groups, () => false, new Set())
    expect(result.map((group) => group.label)).toEqual(['Application'])
    expect(result[0]?.items).toContainEqual(item('/custom'))
    expect(result[0]?.items.find((parent) => parent.label === 'Dashboard')).toBeUndefined()
    expect(
      result[0]?.items.find((parent) => parent.label === 'Diary & Tasks')?.children,
    ).toContainEqual(item('/apps/templates/abc/records'))
    expect(groups).toEqual(before)
  })
  it('normalizes every visible registry destination into one ordered module tree', () => {
    const legacy = [
      'Overview',
      'Frontline',
      'Knowledge',
      'Assets & people',
      'Assurance',
      'Administration',
    ]
    const groups = legacy.map((label) => ({
      label,
      items: NAV_MODULES.filter((module) => module.group === label && !module.boardHidden).map(
        (module) => ({
          href: module.href,
          label: module.label,
          iconKey: module.iconKey,
        }),
      ),
    }))
    const before = structuredClone(groups)
    const result = approvedNavigation(
      groups,
      () => true,
      new Set<ModuleKey>([
        'hospitality.properties',
        'hospitality.maintenance',
        'hospitality.compliance',
      ]),
    )
    expect(result.map((group) => group.label)).toEqual(['Application'])
    const parents = result[0]!.items
    expect(
      parents
        .filter((parent) =>
          APPROVED_APPLICATION_GROUPS.includes(
            parent.label as (typeof APPROVED_APPLICATION_GROUPS)[number],
          ),
        )
        .map((parent) => parent.label),
    ).toEqual(
      APPROVED_APPLICATION_GROUPS.filter((label) =>
        parents.some((parent) => parent.label === label),
      ),
    )
    expect(
      parents
        .filter(
          (parent) =>
            APPROVED_APPLICATION_GROUPS.includes(
              parent.label as (typeof APPROVED_APPLICATION_GROUPS)[number],
            ) &&
            parent.label !== 'Dashboard' &&
            parent.label !== 'Properties',
        )
        .every((parent) => parent.groupOnly && parent.children?.length),
    ).toBe(true)
    expect(parents.find((parent) => parent.label === 'Dashboard')).toMatchObject({
      href: '/dashboard',
    })
    expect(parents.find((parent) => parent.label === 'Dashboard')?.children).toBeUndefined()
    const destinations = parents.flatMap((parent) => [
      parent.href,
      ...(parent.children ?? []).map((child) => child.href),
    ])
    for (const original of groups.flatMap((group) => group.items))
      expect(destinations).toContain(original.href)
    expect(parents.find((parent) => parent.label === 'Risk')?.children).toEqual([
      expect.objectContaining({ href: '/hospitality/risk', label: 'Risk Assessments' }),
      expect.objectContaining({
        href: '/hospitality/risk/review-schedule',
        label: 'Review Schedule',
      }),
    ])
    expect(parents.find((parent) => parent.label === 'Reports')?.children).toContainEqual(
      expect.objectContaining({ href: '/insights' }),
    )
    expect(groups).toEqual(before)
  })
  it('preserves only supplied destinations and resolves authorized pinned forms without a second section', () => {
    const groups = [
      {
        label: 'Frontline',
        items: [
          {
            ...item('/apps/templates/toolbox/records'),
            label: 'Toolbox talks',
            approvedParent: 'Training' as const,
          },
          item('/journals'),
        ],
      },
    ]
    const result = approvedNavigation(groups, () => false, new Set())
    expect(result).toHaveLength(1)
    expect(result[0]!.items.map((parent) => parent.label)).toEqual(['Diary & Tasks', 'Training'])
    expect(result[0]!.items.find((parent) => parent.label === 'Training')?.children).toEqual([
      groups[0]!.items[0],
    ])
    expect(flatten(result).some((entry) => entry.href === '/admin/settings')).toBe(false)
    expect(flatten(result).some((entry) => entry.href === '/hospitality/maintenance')).toBe(false)
  })
  it('matches query tabs without confusing their active states', () => {
    const groups = [
      {
        items: [
          item('/hospitality/metering?tab=history'),
          item('/hospitality/metering?tab=setup'),
          item('/hospitality/metering'),
        ],
      },
    ]
    expect(findActiveNavHref('/hospitality/metering?tab=history&q=test', groups)).toBe(
      '/hospitality/metering?tab=history',
    )
    expect(findActiveNavHref('/hospitality/metering?tab=setup', groups)).toBe(
      '/hospitality/metering?tab=setup',
    )
    expect(findActiveNavHref('/hospitality/metering-elsewhere', groups)).toBeNull()
  })
})

it('continues to exclude legacy suppressed modules from default preferences', () => {
  const keys = buildDefaultNavConfig()
    .groups.flatMap((group) => group.items)
    .map((item) => (item.kind === 'module' ? item.moduleKey : ''))
  expect(keys).not.toContain('ppe')
  expect(keys).not.toContain('tools')
  expect(keys).not.toContain('locations')
})
