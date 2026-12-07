'use client'

import { useRouter } from 'next/navigation'
import { Select } from '@beaconhs/ui'
import { mergeHref, pickString } from '@/lib/list-params'

export function DirectoryFilters({
  currentParams,
  filters,
}: {
  currentParams: Record<string, string | string[] | undefined>
  filters: {
    key: string
    label: string
    allLabel: string
    defaultValue?: string
    options: { value: string; label: string }[]
  }[]
}) {
  const router = useRouter()
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {filters.map((filter) => (
        <label
          key={filter.key}
          className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          <span>{filter.label}</span>
          <Select
            aria-label={filter.label}
            value={pickString(currentParams[filter.key]) ?? filter.defaultValue ?? ''}
            onChange={(event) =>
              router.push(
                mergeHref('/people', currentParams, {
                  [filter.key]: event.target.value || undefined,
                  page: 1,
                }) as never,
              )
            }
          >
            <option value={filter.key === 'status' ? 'all' : ''}>{filter.allLabel}</option>
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </label>
      ))}
    </div>
  )
}
