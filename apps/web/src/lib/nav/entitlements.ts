import type { ModuleKey } from '../module-entitlements/catalogue'

// Navigation is deliberately only a presentation layer. This mapping keeps a
// disabled module out of the tenant shell while the route and service guards
// remain the authority for every request and mutation.
const NAV_MODULE_ENTITLEMENTS: Record<string, ModuleKey> = {
  dashboard: 'platform.dashboard',
  assistant: 'platform.assistant',
  feed: 'platform.feed',
  my: 'platform.workspace',
  notifications: 'platform.inbox',
  inspections: 'platform.inspections',
  hazid: 'platform.hazard-assessments',
  journals: 'platform.journals',
  incidents: 'platform.incidents',
  'corrective-actions': 'platform.corrective-actions',
  tools: 'platform.tools',
  training: 'platform.training',
  documents: 'platform.documents',
  help: 'platform.user-guide',
  people: 'platform.people',
  hospitality: 'hospitality.properties',
  'hospitality-risk': 'platform.risk',
  'hospitality-handover': 'platform.handover',
  'hospitality-metering': 'platform.metering',
  'hospitality-maintenance': 'platform.maintenance',
  locations: 'platform.locations',
  equipment: 'platform.equipment',
  ppe: 'platform.ppe',
  compliance: 'platform.compliance',
  insights: 'platform.insights',
  reports: 'platform.reports',
  admin: 'platform.admin',
  forms: 'platform.builder',
}

export function isNavModuleEntitled(
  moduleKey: string,
  entitledModules: ReadonlySet<ModuleKey>,
): boolean {
  const requiredEntitlement = NAV_MODULE_ENTITLEMENTS[moduleKey]
  return requiredEntitlement !== undefined && entitledModules.has(requiredEntitlement)
}

export function moduleEntitlementForNav(moduleKey: string): ModuleKey | undefined {
  return NAV_MODULE_ENTITLEMENTS[moduleKey]
}
