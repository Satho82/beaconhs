export const widgets = {
  actions: 'My Action Centre',
  properties: 'Property overview',
  deadlines: 'Upcoming deadlines',
  shortcuts: 'Quick actions',
  compliance: 'Risk and compliance',
  training: 'People and training',
  handover: 'Handover overview',
  approvals: 'Approvals overview',
} as const

export type WidgetId = keyof typeof widgets
export type WidgetPreference = { id: WidgetId; enabled: boolean }

export function widgetPreferences(saved?: Array<{ id: string; enabled: boolean }>) {
  const ids = Object.keys(widgets) as WidgetId[]
  const ordered = new Map<WidgetId, boolean>()
  for (const item of saved ?? []) {
    if (ids.includes(item.id as WidgetId)) ordered.set(item.id as WidgetId, item.enabled)
  }
  for (const id of ids) {
    if (!ordered.has(id))
      ordered.set(id, ['actions', 'properties', 'deadlines', 'shortcuts'].includes(id))
  }
  return Array.from(ordered, ([id, enabled]): WidgetPreference => ({ id, enabled }))
}
