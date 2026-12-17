'use client'

import { Button } from '@beaconhs/ui'
import { GeneratedValue, useGeneratedValueTranslations } from '@/i18n/generated'
import { deleteMaintenanceIssueAction } from './actions'

export function DeleteIssueButton({ issueId }: { issueId: string }) {
  const translateValue = useGeneratedValueTranslations()
  return (
    <form
      action={deleteMaintenanceIssueAction}
      onSubmit={(event) => {
        if (
          !window.confirm(
            translateValue(
              'Delete this maintenance issue? It will be removed from the queue, but its history will be retained.',
            ),
          )
        )
          event.preventDefault()
      }}
    >
      <input type="hidden" name="issueId" value={issueId} />
      <Button type="submit" variant="destructive">
        <GeneratedValue value="Delete issue" />
      </Button>
    </form>
  )
}
