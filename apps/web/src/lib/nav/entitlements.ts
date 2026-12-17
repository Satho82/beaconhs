import type { ModuleKey } from '../module-entitlements/catalogue'
const NAV_MODULE_ENTITLEMENTS: Partial<Record<string, ModuleKey>> = {
  dashboard: 'platform.dashboard',
  assistant: 'platform.assistant',
  feed: 'platform.feed',
  my: 'platform.workspace',
  notifications: 'platform.inbox',
  hazid: 'platform.hazard-assessments',
  tools: 'platform.tools',
  documents: 'platform.documents',
  help: 'platform.user-guide',
  locations: 'platform.locations',
  ppe: 'platform.ppe',
  insights: 'platform.insights',
  reports: 'platform.reports',
  admin: 'platform.admin',
  forms: 'platform.builder',
  hospitality: 'hospitality.properties',
  compliance: 'hospitality.compliance',
  'hospitality-maintenance': 'hospitality.maintenance',
  approvals: 'approvals',
  journals: 'core.diary-tasks',
  'hospitality-risk': 'core.risk',
  inspections: 'core.inspections',
  incidents: 'core.incidents',
  'corrective-actions': 'core.action-plans',
  training: 'core.training',
  people: 'core.people',
  'hospitality-handover': 'core.handover',
  equipment: 'core.assets-reminders',
  'hospitality-metering': 'core.metering',
}
export function isNavModuleEntitled(
  moduleKey: string,
  entitledModules: ReadonlySet<ModuleKey>,
): boolean {
  const requiredEntitlement = moduleEntitlementForNav(moduleKey)
  return !requiredEntitlement || entitledModules.has(requiredEntitlement)
}

export function moduleEntitlementForNav(moduleKey: string): ModuleKey | undefined {
  return NAV_MODULE_ENTITLEMENTS[moduleKey]
}

export function isPinnedFormEntitled(
  key: string | null,
  entitledModules: ReadonlySet<ModuleKey>,
): boolean {
  return key !== 'toolbox-talk' || entitledModules.has('core.training')
}
