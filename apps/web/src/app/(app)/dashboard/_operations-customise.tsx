'use client'

import { useState, useTransition } from 'react'
import { ArrowDown, ArrowUp, Settings2 } from 'lucide-react'
import { Button } from '@beaconhs/ui'
import {
  GeneratedValue,
  useGeneratedTranslations,
  useGeneratedValueTranslations,
} from '@/i18n/generated'
import { saveOperationsPreferences } from './_operations-actions'
import {
  widgetPreferences,
  widgets,
  type WidgetId,
  type WidgetPreference,
} from './_operations-widgets'

export function OperationsCustomise({
  initial,
  available,
}: {
  initial: WidgetPreference[]
  available: WidgetId[]
}) {
  const translate = useGeneratedTranslations()
  const label = useGeneratedValueTranslations()
  const [items, setItems] = useState(initial)
  const [message, setMessage] = useState('')
  const [pending, start] = useTransition()
  const visible = items.filter((item) => available.includes(item.id))

  function move(id: WidgetId, offset: number) {
    const neighbour = visible[visible.findIndex((item) => item.id === id) + offset]
    if (!neighbour) return
    setItems((current) => {
      const next = [...current]
      const from = next.findIndex((item) => item.id === id)
      const to = next.findIndex((item) => item.id === neighbour.id)
      ;[next[from], next[to]] = [next[to]!, next[from]!]
      return next
    })
    setMessage('')
  }

  function save(reset = false) {
    start(async () => {
      const ok = await saveOperationsPreferences(reset ? null : items)
      if (ok && reset) setItems(widgetPreferences())
      setMessage(
        ok
          ? reset
            ? 'Default layout restored.'
            : 'Layout saved.'
          : 'Could not save your layout. Try again.',
      )
    })
  }

  return (
    <details className="uv-surface max-w-full min-w-0 px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">
        <Settings2 size={16} aria-hidden className="mr-2 inline" />
        <GeneratedValue value="Customise dashboard" />
      </summary>
      <fieldset disabled={pending} className="mt-3 min-w-0 space-y-2">
        <legend className="sr-only">
          <GeneratedValue value="Dashboard widgets" />
        </legend>
        {visible.map((item, index) => (
          <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
            <label className="flex min-w-0 items-start gap-2">
              <input
                className="mt-1"
                type="checkbox"
                checked={item.enabled}
                onChange={(event) => {
                  const enabled = event.target.checked
                  setItems((current) =>
                    current.map((row) => (row.id === item.id ? { ...row, enabled } : row)),
                  )
                  setMessage('')
                }}
              />
              <GeneratedValue value={widgets[item.id]} />
            </label>
            <div className="flex shrink-0 gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={index === 0}
                aria-label={translate('m_173de83d7b07de', { value0: label(widgets[item.id]) })}
                onClick={() => move(item.id, -1)}
              >
                <ArrowUp size={16} aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={index === visible.length - 1}
                aria-label={translate('m_0f418b9323a312', { value0: label(widgets[item.id]) })}
                onClick={() => move(item.id, 1)}
              >
                <ArrowDown size={16} aria-hidden />
              </Button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="button" size="sm" onClick={() => save()}>
            <GeneratedValue value="Save layout" />
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => save(true)}>
            <GeneratedValue value="Restore defaults" />
          </Button>
        </div>
        <p role="status" className="text-sm">
          <GeneratedValue value={message} />
        </p>
      </fieldset>
    </details>
  )
}
