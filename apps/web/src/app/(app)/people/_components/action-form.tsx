'use client'

import { useActionState, type ReactNode } from 'react'
import { Button } from '@beaconhs/ui'

export type PeopleFormState = { error?: string; saved?: boolean }

export function PeopleActionForm({
  action,
  children,
  label,
}: {
  action: (state: PeopleFormState, data: FormData) => Promise<PeopleFormState>
  children: ReactNode
  label: string
}) {
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit} className="space-y-3">
      <fieldset disabled={pending} className="space-y-3">
        {children}
      </fieldset>
      <div aria-live="polite">
        {state.error && (
          <p role="alert" className="text-sm text-red-700">
            {state.error}
          </p>
        )}
        {state.saved && <p className="text-sm text-emerald-700">Saved.</p>}
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : label}
      </Button>
    </form>
  )
}
