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
  if (/^\/hospitality\/properties\/[^/]+\/diary(?:\/|$)/.test(pathname)) return 'hospitality.diary'
  if (/^\/hospitality\/properties\/[^/]+\/signoff(?:\/|$)/.test(pathname))
    return 'hospitality.manager-signoff'

  return NAV_ROUTE_ENTITLEMENTS.find(
    (entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`),
  )?.moduleKey
}

const API_ENTITY_ENTITLEMENTS: Record<string, ModuleKey> = {
  incidents: 'core.incidents',
  incident_rates: 'core.incidents',
  corrective_actions: 'core.action-plans',
  training_records: 'core.training',
  skill_assignments: 'core.training',
  training_matrix: 'core.training',
  inspection_records: 'core.inspections',
  documents: 'platform.documents',
  equipment_items: 'core.assets-reminders',
  equipment_fleet: 'core.assets-reminders',
  vehicle_log_entries: 'core.assets-reminders',
  vehicle_log_monthly: 'core.assets-reminders',
  ppe_items: 'platform.ppe',
  compliance_status: 'hospitality.compliance',
  monitored_sessions: 'platform.tools',
  hazid_signatures: 'platform.hazard-assessments',
}

export function moduleEntitlementForApiEntity(entityKey: string): ModuleKey | undefined {
  return API_ENTITY_ENTITLEMENTS[entityKey]
}
