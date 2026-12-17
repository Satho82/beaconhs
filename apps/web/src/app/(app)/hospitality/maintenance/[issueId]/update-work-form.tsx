'use client'

import { useState, type FormEvent, type ReactNode } from 'react'

export function UpdateWorkForm({
  action,
  children,
  missingNotesMessage,
  missingAssigneeMessage,
}: {
  action: (formData: FormData) => void | Promise<void>
  children: ReactNode
  missingNotesMessage: string
  missingAssigneeMessage: string
}) {
  const [error, setError] = useState('')
  function validate(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget
    const data = new FormData(form)
    const status = String(data.get('status') ?? '')
    const missingNotes =
      (status === 'completed' || status === 'closed') &&
      !String(data.get('resolutionNotes') ?? '').trim()
    const missingAssignee = status === 'assigned' && !String(data.get('assignee') ?? '')
    if (missingNotes || missingAssignee) {
      event.preventDefault()
      setError(missingNotes ? missingNotesMessage : missingAssigneeMessage)
      const field = form.elements.namedItem(missingNotes ? 'resolutionNotes' : 'assignee')
      if (field instanceof HTMLElement) field.focus()
      return
    }
    setError('')
  }
  return (
    <form
      action={action}
      onSubmit={validate}
      id="update-work"
      className="mt-4 grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
    >
      {error && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 sm:col-span-2"
        >
          {error}
        </p>
      )}
      {children}
    </form>
  )
}
