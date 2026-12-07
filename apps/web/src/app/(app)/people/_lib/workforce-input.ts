import {
  optionalTextInput,
  requiredDateInput,
  optionalDateInput,
  requireEnumInput,
  requireUuidInput,
} from '@/lib/mutation-input'
import { SERVICE_CATEGORIES } from './service-categories'

export function parseWorkforceDetails(data: FormData) {
  const employmentType = requireEnumInput(
    data.get('employmentType'),
    ['employee', 'contractor'] as const,
    'Employment type',
  )
  const company = optionalTextInput(data.get('company'), 'Company', 200)
  const selection = optionalTextInput(data.get('serviceCategory'), 'Service category', 120)
  if (
    selection &&
    selection !== 'Custom' &&
    !SERVICE_CATEGORIES.some((value) => value === selection)
  )
    throw new Error('Choose a valid service category or Custom.')
  const serviceCategory =
    selection === 'Custom'
      ? optionalTextInput(data.get('customServiceCategory'), 'Custom service category', 120)
      : selection
  if (selection === 'Custom' && !serviceCategory)
    throw new Error('Custom service category is required.')
  if (employmentType === 'contractor' && !company)
    throw new Error('Company is required for a contractor.')
  return { employmentType, company, serviceCategory }
}

export function parsePropertyAssignment(data: FormData) {
  const personId = requireUuidInput(data.get('personId'), 'Person')
  const orgUnitId = requireUuidInput(data.get('orgUnitId'), 'Property site')
  const validFrom = requiredDateInput(data.get('validFrom'), 'Start date')
  const validTo = optionalDateInput(data.get('validTo'), 'End date')
  if (validTo && validTo < validFrom) throw new Error('End date must not precede the start date.')
  return { personId, orgUnitId, validFrom, validTo }
}
