import { describe, expect, it } from 'vitest'
import { plannerDueDates, plannerMonthStatus } from './planner-calendar'

describe('compliance planner dates', () => {
  it('schedules weekly dates across a year without inventing dates before the start', () => {
    expect(plannerDueDates('2027-12-20', 'weekly', 2027)).toEqual(['2027-12-20', '2027-12-27'])
    expect(plannerDueDates('2028-01-03', 'weekly', 2027)).toEqual([])
  })
  it('keeps the original monthly anchor after a short month and leap day', () => {
    expect(plannerDueDates('2028-01-31', 'monthly', 2028).slice(0, 3)).toEqual([
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
    ])
  })
  it('supports quarterly, six-monthly and yearly schedules from the selected date', () => {
    expect(plannerDueDates('2027-03-10', 'quarterly', 2027)).toEqual([
      '2027-03-10',
      '2027-06-10',
      '2027-09-10',
      '2027-12-10',
    ])
    expect(plannerDueDates('2027-03-10', 'six_monthly', 2028)).toEqual(['2028-03-10', '2028-09-10'])
    expect(plannerDueDates('2027-03-10', 'yearly', 2028)).toEqual(['2028-03-10'])
  })
  it('gives overdue priority over completed and due checks in the same month', () => {
    const today = '2027-03-20'
    expect(
      plannerMonthStatus(
        [
          { dueOn: '2027-03-05', completedAt: new Date('2027-03-05T12:00:00Z') },
          { dueOn: '2027-03-12', completedAt: null },
          { dueOn: '2027-03-20', completedAt: null },
        ],
        today,
      ),
    ).toBe('overdue')
  })
  it('distinguishes unscheduled, upcoming, due and fully completed months', () => {
    const today = '2027-03-20'
    expect(plannerMonthStatus([], today)).toBe('not_scheduled')
    expect(plannerMonthStatus([{ dueOn: '2027-03-21', completedAt: null }], today)).toBe('upcoming')
    expect(plannerMonthStatus([{ dueOn: '2027-03-20', completedAt: null }], today)).toBe('due')
    expect(plannerMonthStatus([{ dueOn: '2027-03-05', completedAt: new Date() }], today)).toBe(
      'complete',
    )
  })
  it('rejects impossible calendar dates', () => {
    expect(() => plannerDueDates('2027-02-30', 'monthly', 2027)).toThrow()
  })
})

describe('current compliance cycle', () => {
  it('keeps the oldest missed check overdue even when a later one is complete', async () => {
    const { plannerCurrentCycle } = await import('./planner-calendar')
    expect(plannerCurrentCycle('2027-01-01', 'monthly', ['2027-02-01'], '2027-03-01')).toEqual({
      status: 'overdue',
      dueOn: '2027-01-01',
    })
  })
  it('reports the next due date when the previous cycle is complete', async () => {
    const { plannerCurrentCycle } = await import('./planner-calendar')
    expect(plannerCurrentCycle('2027-01-01', 'monthly', ['2027-01-01'], '2027-01-15')).toEqual({
      status: 'completed',
      dueOn: '2027-02-01',
    })
  })
  it('marks an uncompleted check due today as pending', async () => {
    const { plannerCurrentCycle } = await import('./planner-calendar')
    expect(plannerCurrentCycle('2027-01-01', 'yearly', [], '2027-01-01')).toEqual({
      status: 'pending',
      dueOn: '2027-01-01',
    })
  })
})

describe('schedule revisions', () => {
  it('retains earlier due dates when frequency changes', async () => {
    const { plannerVersionDueDates } = await import('./planner-calendar')
    expect(
      plannerVersionDueDates(
        [
          { firstDueOn: '2027-01-01', untilOn: '2027-03-31', frequency: 'monthly' },
          { firstDueOn: '2027-04-01', untilOn: null, frequency: 'quarterly' },
        ],
        2027,
      ),
    ).toEqual(['2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-07-01', '2027-10-01'])
  })
})
