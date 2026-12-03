/**
 * The commercial module catalogue. These keys are deliberately independent of
 * navigation and routes: a hidden navigation item is not an authorization
 * decision, and a route may require more than one module in future.
 *
 * Entitlements are tenant-scoped in the MVP. The persistence model can later
 * resolve a group plan and property overrides into the same effective keys
 * without changing callers of this catalogue.
 */
export const MODULE_CATALOGUE = [
  // Core sidebar modules remain available to existing tenants until a platform
  // operator deliberately disables them. Optional hospitality modules stay opt-in.
  {
    key: 'platform.dashboard',
    name: 'Dashboard',
    description: 'Tenant dashboard and overview.',
    defaultEnabled: true,
  },
  {
    key: 'platform.assistant',
    name: 'Assistant',
    description: 'In-app AI assistant.',
    defaultEnabled: true,
  },
  {
    key: 'platform.feed',
    name: 'Feed',
    description: 'Operational activity feed.',
    defaultEnabled: true,
  },
  {
    key: 'platform.workspace',
    name: 'Workspace',
    description: 'Personal work and assigned records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.inbox',
    name: 'Inbox',
    description: 'Notifications and inbox.',
    defaultEnabled: true,
  },
  {
    key: 'platform.inspections',
    name: 'Site inspections',
    description: 'Inspection templates and records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.hazard-assessments',
    name: 'Hazard assessments',
    description: 'Hazard and risk assessments.',
    defaultEnabled: true,
  },
  {
    key: 'platform.journals',
    name: 'Journals',
    description: 'Operational journals.',
    defaultEnabled: true,
  },
  {
    key: 'platform.incidents',
    name: 'Incidents',
    description: 'Incident reporting and investigation.',
    defaultEnabled: true,
  },
  {
    key: 'platform.corrective-actions',
    name: 'Corrective actions',
    description: 'Corrective action management.',
    defaultEnabled: true,
  },
  {
    key: 'platform.tools',
    name: 'Tools',
    description: 'Field tools and calculators.',
    defaultEnabled: true,
  },
  {
    key: 'platform.training',
    name: 'Training',
    description: 'Training and competency records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.documents',
    name: 'Documents',
    description: 'Document management.',
    defaultEnabled: true,
  },
  {
    key: 'platform.user-guide',
    name: 'User guide',
    description: 'Built-in help and walkthroughs.',
    defaultEnabled: true,
  },
  {
    key: 'platform.people',
    name: 'People',
    description: 'People and workforce records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.risk',
    name: 'Risk',
    description: 'Risk registers and assessments.',
    defaultEnabled: true,
  },
  {
    key: 'platform.handover',
    name: 'Handover',
    description: 'Operational handover records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.metering',
    name: 'Metering',
    description: 'Meter readings and consumption records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.maintenance',
    name: 'Maintenance',
    description: 'Maintenance plans and work records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.locations',
    name: 'Locations',
    description: 'Locations and site structure.',
    defaultEnabled: true,
  },
  {
    key: 'platform.equipment',
    name: 'Equipment',
    description: 'Equipment and asset records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.ppe',
    name: 'PPE',
    description: 'PPE issue and inspection records.',
    defaultEnabled: true,
  },
  {
    key: 'platform.compliance',
    name: 'Compliance',
    description: 'Compliance obligations and status.',
    defaultEnabled: true,
  },
  {
    key: 'platform.insights',
    name: 'Insights',
    description: 'Analytics and dashboard insights.',
    defaultEnabled: true,
  },
  {
    key: 'platform.reports',
    name: 'Reports',
    description: 'Reporting and scheduled reports.',
    defaultEnabled: true,
  },
  {
    key: 'platform.admin',
    name: 'Tenant settings',
    description: 'Tenant administration and configuration.',
    defaultEnabled: true,
  },
  {
    key: 'platform.builder',
    name: 'Builder',
    description: 'Form and application builder.',
    defaultEnabled: true,
  },
  {
    key: 'hospitality.properties',
    name: 'Hospitality properties',
    description: 'Properties, buildings, floors, rooms, apartments, and room QR targets.',
    defaultEnabled: false,
  },
  {
    key: 'hospitality.maintenance',
    name: 'Hospitality maintenance',
    description: 'Room and hospitality-asset issues, work orders, evidence, and verification.',
    defaultEnabled: false,
  },
  {
    key: 'hospitality.compliance',
    name: 'Hospitality compliance',
    description: 'Hospitality inspections, evidence, verification, and compliance follow-up.',
    defaultEnabled: false,
  },
  {
    key: 'hospitality.diary',
    name: 'Hospitality operational diary',
    description: 'Operational task templates, scheduled occurrences, reminders, and escalations.',
    defaultEnabled: false,
  },
  {
    key: 'hospitality.manager-signoff',
    name: 'Hospitality manager sign-off',
    description: 'Weekly and monthly operational sign-off records.',
    defaultEnabled: false,
  },
] as const

export type ModuleKey = (typeof MODULE_CATALOGUE)[number]['key']

type ModuleDefinition = (typeof MODULE_CATALOGUE)[number]

const MODULES_BY_KEY = new Map<ModuleKey, ModuleDefinition>(
  MODULE_CATALOGUE.map((module) => [module.key, module]),
)

export function isModuleKey(value: string): value is ModuleKey {
  return MODULES_BY_KEY.has(value as ModuleKey)
}

export function getModuleDefinition(moduleKey: ModuleKey): ModuleDefinition {
  return MODULES_BY_KEY.get(moduleKey)!
}

export function isModuleEnabledByDefault(moduleKey: ModuleKey): boolean {
  return getModuleDefinition(moduleKey).defaultEnabled
}
