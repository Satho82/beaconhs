'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Select } from '@beaconhs/ui'
import { useGeneratedValueTranslations } from '@/i18n/generated'
import {
  parsePlannerImport,
  type PlannerImportRow,
} from '@/lib/hospitality/compliance-planner-import'
import { importPlannerItems } from './actions'

export function PlannerImport({ properties }: { properties: { id: string; name: string }[] }) {
  const t = useGeneratedValueTranslations()
  const router = useRouter()
  const [propertyId, setPropertyId] = useState('')
  const [rows, setRows] = useState<PlannerImportRow[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [page, setPage] = useState(0)
  const [pending, start] = useTransition()
  async function readFile(file: File | undefined) {
    setRows([])
    setErrors([])
    setPage(0)
    if (!file) return
    if (file.size > 5000000) {
      setErrors(['Import file exceeds the 5 MB limit.'])
      return
    }
    try {
      const result = parsePlannerImport(await file.text())
      setRows(result.rows)
      setErrors(result.errors)
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not read import file'])
    }
  }
  return (
    <details className="my-4 rounded border p-4">
      <summary className="cursor-pointer font-medium">{t('Import compliance items')}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm">
          {t(
            'Save your spreadsheet as CSV with columns: check, responsible, frequency, first due date, instructions, evidence. Dates must use YYYY-MM-DD.',
          )}
        </p>
        <label className="block">
          {t('Hotel')}{' '}
          <Select
            className="bg-background rounded border p-2"
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
          >
            <option value="">{t('Choose hotel')}</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void readFile(e.target.files?.[0])}
          aria-label={t('Choose CSV file')}
        />
        {errors.length > 0 && (
          <div role="alert" className="text-sm text-red-700">
            {errors.map((e, i) => (
              <p key={i}>{e}</p>
            ))}
          </div>
        )}
        {rows.length > 0 && (
          <>
            <p className="text-sm">
              {t('Review the items before importing.')} {rows.length}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th>{t('Check')}</th>
                    <th>{t('By whom')}</th>
                    <th>{t('Frequency')}</th>
                    <th>{t('First due date')}</th>
                    <th>{t('Instructions')}</th>
                    <th>{t('Evidence')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * 20, page * 20 + 20).map((r, i) => (
                    <tr key={page * 20 + i} className="border-t">
                      <td>{r.title}</td>
                      <td>{r.responsible}</td>
                      <td>{r.frequency}</td>
                      <td>{r.firstDueOn}</td>
                      <td>{r.instructions}</td>
                      <td>{r.evidencePolicy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                {t('Previous')}
              </Button>
              <span>
                {page + 1} / {Math.ceil(rows.length / 20)}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={(page + 1) * 20 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                {t('Next')}
              </Button>
            </div>
            <Button
              type="button"
              disabled={pending || errors.length > 0 || !propertyId}
              onClick={() =>
                start(async () => {
                  try {
                    await importPlannerItems(propertyId, rows)
                    setRows([])
                    setErrors([])
                    router.refresh()
                  } catch (e) {
                    setErrors([e instanceof Error ? e.message : 'Import failed'])
                  }
                })
              }
            >
              {t('Confirm import')}
            </Button>
          </>
        )}
      </div>
    </details>
  )
}
