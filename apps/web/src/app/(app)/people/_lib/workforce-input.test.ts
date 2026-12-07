import { describe, expect, it } from 'vitest'
import { parsePropertyAssignment, parseWorkforceDetails } from './workforce-input'
import { serviceCategorySelection, SERVICE_CATEGORIES } from './service-categories'

function form(values: Record<string, string>) {
  const result = new FormData()
  for (const [key, value] of Object.entries(values)) result.set(key, value)
  return result
}

describe('People workforce inputs', () => {
  it('validates approved and custom categories while preserving existing custom values', () => {
    const base = { employmentType: 'contractor', company: 'Acme' }
    for (const serviceCategory of SERVICE_CATEGORIES)
      expect(parseWorkforceDetails(form({ ...base, serviceCategory })).serviceCategory).toBe(
        serviceCategory,
      )
    expect(serviceCategorySelection('Electrical safety')).toBe('Custom')
    expect(serviceCategorySelection('Electrical')).toBe('Electrical')
    expect(
      parseWorkforceDetails(
        form({
          ...base,
          serviceCategory: 'Custom',
          customServiceCategory: '  Electrical safety  ',
        }),
      ).serviceCategory,
    ).toBe('Electrical safety')
    for (const customServiceCategory of ['', '   ', 'x'.repeat(121)])
      expect(() =>
        parseWorkforceDetails(form({ ...base, serviceCategory: 'Custom', customServiceCategory })),
      ).toThrow()
    expect(() => parseWorkforceDetails(form({ ...base, serviceCategory: 'unapproved' }))).toThrow(
      'Choose a valid',
    )
  })
  it('requires a company for contractors and rejects unsupported employment types', () => {
    expect(() => parseWorkforceDetails(form({ employmentType: 'contractor' }))).toThrow('Company')
    expect(() => parseWorkforceDetails(form({ employmentType: 'administrator' }))).toThrow(
      'Employment type',
    )
    expect(
      parseWorkforceDetails(
        form({
          employmentType: 'contractor',
          company: '  Acme  ',
          serviceCategory: 'Electrical',
          isSuperAdmin: 'true',
        }),
      ),
    ).toEqual({ employmentType: 'contractor', company: 'Acme', serviceCategory: 'Electrical' })
  })
  it('validates calendar dates, inclusive ranges and assignment identifiers', () => {
    const values = {
      personId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      orgUnitId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      validFrom: '2026-10-11',
    }
    expect(parsePropertyAssignment(form(values)).validTo).toBeNull()
    expect(parsePropertyAssignment(form({ ...values, validTo: '2026-10-11' })).validTo).toBe(
      '2026-10-11',
    )
    expect(() => parsePropertyAssignment(form({ ...values, validTo: '2026-10-10' }))).toThrow(
      'End date',
    )
    expect(() => parsePropertyAssignment(form({ ...values, validFrom: '2026-02-30' }))).toThrow()
    expect(() => parsePropertyAssignment(form({ ...values, personId: 'all' }))).toThrow('Person')
  })
})
