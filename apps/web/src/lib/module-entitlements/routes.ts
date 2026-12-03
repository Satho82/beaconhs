import type { ModuleKey } from './catalogue'
import { moduleEntitlementForNav } from '../nav/entitlements'
import { NAV_MODULES } from '../nav/registry'

const NAV_ROUTE_ENTITLEMENTS = NAV_MODULES.map((module) => ({
  href: module.href,
  moduleKey: moduleEntitlementForNav(module.key),
})).sort((a, b) => b.href.length - a.href.length)

/**
 * Returns the module that owns an authenticated route. Platform administration,
 * account settings, and other shell utilities deliberately return undefined so
 * an operator can always re-enable a disabled tenant module.
 */
export function moduleEntitlementForPath(pathname: string): ModuleKey | undefined {
  if (pathname.startsWith('/hospitality/maintenance')) return 'hospitality.maintenance'
  if (pathname.includes('/diary')) return 'hospitality.diary'
  if (pathname.includes('/signoff')) return 'hospitality.manager-signoff'
  if (pathname.startsWith('/hospitality')) return 'hospitality.properties'

  return NAV_ROUTE_ENTITLEMENTS.find(
    (entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`),
  )?.moduleKey
}

const API_ENTITY_ENTITLEMENTS: Record<string, ModuleKey> = {
  incidents: 'platform.incidents',
  incident_rates: 'platform.incidents',
  corrective_actions: 'platform.corrective-actions',
  training_records: 'platform.training',
  skill_assignments: 'platform.training',
  training_matrix: 'platform.training',
  inspection_records: 'platform.inspections',
  documents: 'platform.documents',
  equipment_items: 'platform.equipment',
  equipment_fleet: 'platform.equipment',
  vehicle_log_entries: 'platform.equipment',
  vehicle_log_monthly: 'platform.equipment',
  ppe_items: 'platform.ppe',
  compliance_status: 'platform.compliance',
  monitored_sessions: 'platform.tools',
  hazid_signatures: 'platform.hazard-assessments',
}

export function moduleEntitlementForApiEntity(entityKey: string): ModuleKey | undefined {
  return API_ENTITY_ENTITLEMENTS[entityKey]
}
