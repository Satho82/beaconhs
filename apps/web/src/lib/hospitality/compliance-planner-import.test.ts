import { describe, expect, it } from 'vitest'
import { parsePlannerImport } from './compliance-planner-import'
describe('compliance planner CSV preview', () => {
  it('normalises supported frequencies and retains the requested responsible person', () => {
    const result = parsePlannerImport(
      'check,responsible,frequency,first due date\nFire test,Maintenance,Weekly,2027-01-04\nLift,Contractor,Every 6 months,2027-03-01',
    )
    expect(result.errors).toEqual([])
    expect(result.rows).toEqual([
      {
        title: 'Fire test',
        responsible: 'Maintenance',
        frequency: 'weekly',
        firstDueOn: '2027-01-04',
        instructions: '',
        evidencePolicy: 'either',
      },
      {
        title: 'Lift',
        responsible: 'Contractor',
        frequency: 'six_monthly',
        firstDueOn: '2027-03-01',
        instructions: '',
        evidencePolicy: 'either',
      },
    ])
  })
  it('rejects invalid dates and duplicate names without inventing dates', () => {
    const result = parsePlannerImport(
      'check,responsible,frequency,first due date\nAlarm,A,annual,2027-02-30\nAlarm,B,weekly,',
    )
    expect(result.errors.some((e) => e.includes('duplicated'))).toBe(true)
    expect(result.errors.filter((e) => e.includes('first due date')).length).toBe(2)
  })
  it('does not guess ambiguous biannual frequencies', () => {
    expect(
      parsePlannerImport('check,responsible,frequency,first due date\nLift,A,biannual,2027-01-01')
        .errors,
    ).toContain('Row 2: frequency is invalid.')
  })
})
