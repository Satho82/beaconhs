'use client'

import { GeneratedText, GeneratedValue, useGeneratedValueTranslations } from '@/i18n/generated'

import Link from 'next/link'
import { Badge } from '@beaconhs/ui'
import { MoreHorizontal } from 'lucide-react'
import { RowSelectionButton, SelectVisibleRowsButton } from '@/components/row-selection-buttons'
import { SortTh } from '@/components/sortable-th'
import { ListCard, MobileCardList } from '@/components/list-card'
import { useRowSelection } from '@/lib/row-selection'
import { BulkPeopleBar, type DepartmentOption, type GroupOption } from './_bulk-bar'

export type PeopleTableRow = {
  id: string
  firstName: string
  lastName: string
  employeeNo: string | null
  primaryTitleName: string | null
  departmentName: string | null
  tradeName: string | null
  hireDate: string | null
  status: 'active' | 'inactive' | 'terminated'
  company?: string | null
  serviceCategory?: string | null
  email: string | null
  employmentType: 'employee' | 'contractor'
  properties: string[]
}

export function PeopleRecordsTable({
  rows,
  groups,
  departments,
  basePath,
  currentParams,
  sort,
  dir,
  canManage,
  canExport,
}: {
  rows: PeopleTableRow[]
  groups: GroupOption[]
  departments: DepartmentOption[]
  basePath: string
  currentParams: Record<string, string | string[] | undefined>
  sort: string
  dir: 'asc' | 'desc'
  /** Viewer may run the bulk mutations (group / department / status). */
  canManage: boolean
  /** Viewer may export the selected rows to CSV. */
  canExport: boolean
}) {
  const tGeneratedValue = useGeneratedValueTranslations()
  // No bulk action is available to this viewer — skip the selection UI entirely.
  const canBulk = canManage || canExport
  const contractorView = currentParams.kind === 'contractor'
  const { selected, selectedIds, allSelected, toggleOne, toggleAll, clear } = useRowSelection(rows)

  const sortProps = { basePath, currentParams, sort, dir }

  return (
    <>
      {/* Phones: tappable cards (bulk-select via the leading checkbox). */}
      <MobileCardList>
        <GeneratedValue
          value={rows.map((r) => (
            <ListCard
              key={r.id}
              href={`/people/${r.id}`}
              leading={
                canBulk ? (
                  <RowSelectionButton
                    id={r.id}
                    selected={selected.has(r.id)}
                    onToggle={toggleOne}
                  />
                ) : undefined
              }
              avatarName={`${r.firstName} ${r.lastName}`}
              reference={r.employeeNo ?? undefined}
              status={
                <Badge
                  variant={
                    r.status === 'active'
                      ? 'success'
                      : r.status === 'inactive'
                        ? 'secondary'
                        : 'destructive'
                  }
                >
                  <GeneratedValue value={r.status} />
                </Badge>
              }
              title={tGeneratedValue(`${r.firstName} ${r.lastName}`)}
              meta={
                [
                  r.primaryTitleName,
                  r.departmentName,
                  r.tradeName,
                  r.company,
                  r.serviceCategory,
                  r.employmentType === 'contractor' ? 'Contractor' : 'Staff',
                  r.properties.join(', '),
                  r.hireDate ? `Hired ${r.hireDate}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
            />
          ))}
        />
      </MobileCardList>

      {/* Tablet/desktop: full sortable table. */}
      <div className="uv-surface hidden overflow-x-auto sm:block">
        <table className="w-full text-sm [&_th]:px-4 [&_th]:py-3">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
              <GeneratedValue
                value={
                  canBulk ? (
                    <th className="w-8 px-4 py-3">
                      <SelectVisibleRowsButton allSelected={allSelected} onToggleAll={toggleAll} />
                    </th>
                  ) : null
                }
              />
              <SortTh column="name" {...sortProps}>
                <GeneratedText id="m_02b18d5c7f6f2d" />
              </SortTh>
              {contractorView ? (
                <th>Company</th>
              ) : (
                <SortTh column="employee_no" {...sortProps}>
                  <GeneratedText id="m_0230d1a18b5206" />
                </SortTh>
              )}
              {contractorView ? (
                <th>Trade / Service</th>
              ) : (
                <SortTh column="department" {...sortProps}>
                  <GeneratedText id="m_1af68228b8305a" />
                </SortTh>
              )}
              <SortTh column="title" {...sortProps}>
                Role
              </SortTh>
              <th>Properties</th>
              <th>Type</th>
              <SortTh column="status" {...sortProps}>
                <GeneratedText id="m_0b9da892d6faf0" />
              </SortTh>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            <GeneratedValue
              value={rows.map((r) => {
                const isSelected = selected.has(r.id)
                return (
                  <tr
                    key={r.id}
                    className={
                      isSelected
                        ? 'bg-orange-50/60 dark:bg-orange-500/10'
                        : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/60'
                    }
                  >
                    <GeneratedValue
                      value={
                        canBulk ? (
                          <td className="w-8 px-4 py-3">
                            <RowSelectionButton
                              id={r.id}
                              selected={isSelected}
                              onToggle={toggleOne}
                            />
                          </td>
                        ) : null
                      }
                    />
                    <td className="px-4 py-3">
                      <Link
                        href={`/people/${r.id}` as any}
                        className="flex items-center gap-2 font-medium text-slate-900 hover:underline dark:text-slate-100"
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-200"
                        >
                          {r.firstName[0]}
                          {r.lastName[0]}
                        </span>
                        <span>
                          {r.firstName} {r.lastName}
                          <span className="block text-xs font-normal text-slate-500">
                            {r.email}
                          </span>
                        </span>
                      </Link>
                      {r.company && !contractorView && (
                        <p className="text-xs text-slate-500">
                          {r.company}
                          {r.serviceCategory ? ` · ${r.serviceCategory}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <GeneratedValue value={(contractorView ? r.company : r.employeeNo) ?? '—'} />
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <GeneratedValue
                        value={
                          (contractorView
                            ? (r.serviceCategory ?? r.tradeName)
                            : r.departmentName) ?? '—'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <GeneratedValue value={r.primaryTitleName ?? '—'} />
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {r.properties.length
                        ? r.properties.map((property) => <div key={property}>{property}</div>)
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      <Badge
                        variant="secondary"
                        className={
                          r.employmentType === 'contractor'
                            ? 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-200'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200'
                        }
                      >
                        {r.employmentType === 'contractor' ? 'Contractor' : 'Staff'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.status === 'active'
                            ? 'success'
                            : r.status === 'inactive'
                              ? 'secondary'
                              : 'destructive'
                        }
                      >
                        <GeneratedValue value={r.status} />
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/people/${r.id}`}
                        aria-label={`Open ${r.firstName} ${r.lastName}`}
                        className="inline-flex rounded p-1 text-slate-600 hover:bg-slate-100"
                      >
                        <MoreHorizontal size={16} />
                      </Link>
                    </td>
                  </tr>
                )
              })}
            />
          </tbody>
        </table>
      </div>
      <GeneratedValue
        value={
          canBulk ? (
            <BulkPeopleBar
              selectedIds={selectedIds}
              onClear={clear}
              groups={groups}
              departments={departments}
              canManage={canManage}
              canExport={canExport}
            />
          ) : null
        }
      />
    </>
  )
}
