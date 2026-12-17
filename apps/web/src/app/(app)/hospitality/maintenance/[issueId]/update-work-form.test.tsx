// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { UpdateWorkForm } from './update-work-form'

describe('maintenance update validation', () => {
  it('explains missing notes before submitting a completed job', async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const action = vi.fn()
    await act(() =>
      root.render(
        <UpdateWorkForm
          action={action}
          missingNotesMessage="Add resolution notes"
          missingAssigneeMessage="Choose an assignee"
        >
          <select name="status" defaultValue="completed">
            <option value="completed">Completed</option>
          </select>
          <textarea name="resolutionNotes" />
          <button type="submit">Save</button>
        </UpdateWorkForm>,
      ),
    )
    const form = host.querySelector('form')!
    await act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Add resolution notes')
    expect(action).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(host.querySelector('textarea'))
    await act(() => root.unmount())
    host.remove()
  })
})
