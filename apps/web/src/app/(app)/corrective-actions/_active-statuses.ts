import { eq, inArray, lt } from 'drizzle-orm'
import { correctiveActions } from '@beaconhs/db/schema'

export const activeActionStatuses = ['open', 'in_progress', 'pending_verification'] as const

export function actionStatusFilter(status: string | undefined) {
  if (status === 'active') return inArray(correctiveActions.status, activeActionStatuses)
  const value = correctiveActions.status.enumValues.find((option) => option === status)
  return value ? eq(correctiveActions.status, value) : undefined
}

export function overdueActionFilter(timeZone: string) {
  return lt(correctiveActions.dueOn, new Intl.DateTimeFormat('sv-SE', { timeZone }).format())
}
