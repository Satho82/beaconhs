'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { isUuid } from '@/lib/list-params'
import { requireRequestContext } from '@/lib/auth'
import {
  attachMaintenanceEvidence,
  deleteMaintenanceIssue,
  type MaintenanceEvidenceStage,
} from '@/lib/hospitality/maintenance'

export async function attachMaintenanceEvidenceAction(
  issueId: string,
  stage: MaintenanceEvidenceStage,
  attachmentIds: string[],
) {
  const ctx = await requireRequestContext()
  await attachMaintenanceEvidence(ctx, issueId, stage, attachmentIds)
  revalidatePath(`/hospitality/maintenance/${issueId}`)
}

export async function deleteMaintenanceIssueAction(formData: FormData) {
  const issueId = String(formData.get('issueId') ?? '')
  if (!isUuid(issueId)) throw new Error('Invalid maintenance issue')
  const ctx = await requireRequestContext()
  await deleteMaintenanceIssue(ctx, issueId)
  revalidatePath('/hospitality/maintenance')
  revalidatePath('/dashboard')
  redirect('/hospitality/maintenance')
}
