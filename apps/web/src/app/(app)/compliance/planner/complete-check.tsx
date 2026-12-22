'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@beaconhs/ui'
import { FileUpload, type AttachedFile } from '@/components/file-upload'
import { useGeneratedValueTranslations } from '@/i18n/generated'
import { completePlannerCheck } from './actions'

export function CompleteCheck({ itemId, dueOn }: { itemId: string; dueOn: string }) {
  const t = useGeneratedValueTranslations()
  const router = useRouter()
  const [files, setFiles] = useState<AttachedFile[]>([])
  const [signed, setSigned] = useState(false)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [pending, start] = useTransition()
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <label className="flex gap-2 text-sm">
        <input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} />
        {t('I confirm I completed this check')}
      </label>
      <label className="block text-sm">
        {t('Notes')}
        <textarea
          className="bg-background block w-full rounded border p-2"
          maxLength={4000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <FileUpload
        value={files}
        onChange={setFiles}
        maxFiles={20}
        accept="image/*,application/pdf,.docx,.xlsx"
        onUploadingChange={setUploading}
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(error)}
        </p>
      )}
      <Button
        type="button"
        disabled={pending || uploading}
        onClick={() =>
          start(async () => {
            try {
              await completePlannerCheck({
                itemId,
                dueOn,
                signed,
                notes,
                attachmentIds: files.map((f) => f.attachmentId),
              })
              setError('')
              setFiles([])
              setSigned(false)
              setNotes('')
              router.refresh()
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not complete this check')
            }
          })
        }
      >
        {t('Complete check')}
      </Button>
    </div>
  )
}
