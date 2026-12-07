import { describe, expect, it } from 'vitest'
import { widgetPreferences, widgets } from './_operations-widgets'

describe('operations dashboard preferences', () => {
  it('defaults to the four operational panels and keeps optional widgets off', () => {
    const layout = widgetPreferences()
    expect(layout.map(({ id }) => id)).toEqual(Object.keys(widgets))
    expect(layout.filter(({ enabled }) => enabled).map(({ id }) => id)).toEqual([
      'actions',
      'properties',
      'deadlines',
      'shortcuts',
    ])
  })

  it('restores saved order and disabled widgets while ignoring retired widget IDs', () => {
    const layout = widgetPreferences([
      { id: 'handover', enabled: true },
      { id: 'actions', enabled: false },
      { id: 'retired-widget', enabled: true },
    ])
    expect(layout.slice(0, 3)).toEqual([
      { id: 'handover', enabled: true },
      { id: 'actions', enabled: false },
      { id: 'properties', enabled: true },
    ])
    expect(layout).toHaveLength(Object.keys(widgets).length)
  })
})
