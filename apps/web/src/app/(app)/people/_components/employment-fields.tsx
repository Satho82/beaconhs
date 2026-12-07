'use client'

import { useId, useState } from 'react'
import { Input, Select } from '@beaconhs/ui'
import { SERVICE_CATEGORIES, serviceCategorySelection } from '../_lib/service-categories'

export function EmploymentFields({
  employmentType = 'employee',
  company = '',
  serviceCategory = '',
}: {
  employmentType?: 'employee' | 'contractor'
  company?: string
  serviceCategory?: string
}) {
  const id = useId()
  const [kind, setKind] = useState(employmentType)
  const [category, setCategory] = useState(serviceCategorySelection(serviceCategory))
  const labelClass = 'block flex-1 text-sm font-medium sm:min-h-10'
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-type`} className={labelClass}>
          Employment Type
        </label>
        <Select
          id={`${id}-type`}
          name="employmentType"
          value={kind}
          onChange={(event) => setKind(event.target.value as 'employee' | 'contractor')}
          className="h-10 rounded-md"
        >
          <option value="employee">Employee</option>
          <option value="contractor">Contractor</option>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-company`} className={labelClass}>
          Company <span className="font-normal">(required for contractors)</span>
        </label>
        <Input
          id={`${id}-company`}
          name="company"
          defaultValue={company}
          required={kind === 'contractor'}
          maxLength={200}
          className="h-10 rounded-md"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-category`} className={labelClass}>
          Service Category
        </label>
        <Select
          id={`${id}-category`}
          name="serviceCategory"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="h-10 rounded-md"
        >
          <option value="">Select category</option>
          {SERVICE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
          <option value="Custom">Custom</option>
        </Select>
      </div>
      {category === 'Custom' && (
        <div className="space-y-1 sm:col-span-3">
          <label htmlFor={`${id}-custom`} className="block text-sm font-medium">
            Custom Service Category
          </label>
          <Input
            id={`${id}-custom`}
            name="customServiceCategory"
            defaultValue={
              serviceCategorySelection(serviceCategory) === 'Custom' ? serviceCategory : ''
            }
            required
            pattern=".*\S.*"
            maxLength={120}
            className="h-10 rounded-md"
          />
        </div>
      )}
    </div>
  )
}
