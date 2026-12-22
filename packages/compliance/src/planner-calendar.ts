/** Pure schedule and status rules for a property compliance planner. */
export type PlannerFrequency = 'weekly' | 'monthly' | 'quarterly' | 'six_monthly' | 'yearly'
export type PlannerStatus = 'complete' | 'due' | 'overdue' | 'upcoming' | 'not_scheduled'
export type PlannerOccurrence = {
  dueOn: string
  completedAt: Date | null
}

function parseDay(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid calendar date')
  const d = new Date(value + 'T00:00:00.000Z')
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new Error('Invalid calendar date')
  return d
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Uses the original day of the month as the anchor, clamping short months. */
function addMonths(anchor: Date, count: number): Date {
  const month = anchor.getUTCMonth() + count
  const first = new Date(Date.UTC(anchor.getUTCFullYear(), month, 1))
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate()
  first.setUTCDate(Math.min(anchor.getUTCDate(), lastDay))
  return first
}

/** Return due dates in a year, starting at the first explicitly scheduled date. */
export function plannerDueDates(
  firstDueOn: string,
  frequency: PlannerFrequency,
  year: number,
): string[] {
  if (!Number.isInteger(year) || year < 1900 || year > 9998) throw new Error('Invalid year')
  const start = parseDay(firstDueOn)
  const dates: string[] = []
  const end = Date.UTC(year + 1, 0, 1)
  if (frequency === 'weekly') {
    const startMs = start.getTime()
    const first = Math.max(0, Math.ceil((Date.UTC(year, 0, 1) - startMs) / (7 * 86_400_000)))
    for (let n = first; ; n++) {
      const due = startMs + n * 7 * 86_400_000
      if (due >= end) break
      dates.push(dayKey(new Date(due)))
    }
    return dates
  }
  const intervals = { monthly: 1, quarterly: 3, six_monthly: 6, yearly: 12 } as const
  const step = intervals[frequency]
  if (!step) throw new Error('Invalid frequency')
  const monthsToYear = (year - start.getUTCFullYear()) * 12 - start.getUTCMonth()
  const first = Math.max(0, Math.floor(monthsToYear / step))
  for (let n = first; ; n++) {
    const due = addMonths(start, n * step)
    if (due.getTime() >= end) break
    if (due.getUTCFullYear() === year) dates.push(dayKey(due))
  }
  return dates
}

/** Red takes precedence; future checks remain distinguishable from checks due now. */
export function plannerMonthStatus(
  occurrences: readonly PlannerOccurrence[],
  today: string,
): PlannerStatus {
  parseDay(today)
  if (!occurrences.length) return 'not_scheduled'
  for (const occurrence of occurrences) parseDay(occurrence.dueOn)
  if (occurrences.some((item) => !item.completedAt && item.dueOn < today)) return 'overdue'
  if (occurrences.some((item) => !item.completedAt && item.dueOn === today)) return 'due'
  if (occurrences.every((item) => item.completedAt !== null)) return 'complete'
  return 'upcoming'
}

/** Determine the actual open cycle without assuming that missing evidence exists. */
export function plannerCurrentCycle(
  firstDueOn: string,
  frequency: PlannerFrequency,
  completedDueDates: readonly string[],
  today: string,
): { status: 'completed' | 'pending' | 'overdue'; dueOn: string | null } {
  const first = parseDay(firstDueOn)
  const now = parseDay(today)
  if (firstDueOn > today) return { status: 'pending', dueOn: firstDueOn }
  const complete = new Set(completedDueDates)
  let latestPast: string | null = null
  for (
    let year = first.getUTCFullYear();
    year <= Math.min(9998, now.getUTCFullYear() + 1);
    year++
  ) {
    for (const dueOn of plannerDueDates(firstDueOn, frequency, year)) {
      if (dueOn > today) return { status: latestPast ? 'completed' : 'pending', dueOn }
      if (!complete.has(dueOn)) return { status: dueOn < today ? 'overdue' : 'pending', dueOn }
      latestPast = dueOn
    }
  }
  return { status: latestPast ? 'completed' : 'pending', dueOn: null }
}

export type PlannerScheduleVersion = {
  firstDueOn: string
  untilOn: string | null
  frequency: PlannerFrequency
}

/** Each revision contributes only its own effective period. */
export function plannerVersionDueDates(
  versions: readonly PlannerScheduleVersion[],
  year: number,
): string[] {
  const result = versions.flatMap((version) =>
    plannerDueDates(version.firstDueOn, version.frequency, year).filter(
      (due) => version.untilOn === null || due <= version.untilOn,
    ),
  )
  return [...new Set(result)].sort()
}

export function plannerVersionCurrentCycle(
  versions: readonly PlannerScheduleVersion[],
  completedDueDates: readonly string[],
  today: string,
): { status: 'completed' | 'pending' | 'overdue'; dueOn: string | null } {
  const now = parseDay(today)
  if (!versions.length) return { status: 'pending', dueOn: null }
  const earliest = Math.min(...versions.map((v) => parseDay(v.firstDueOn).getUTCFullYear()))
  const completed = new Set(completedDueDates)
  let latestPast: string | null = null
  const maxYear = Math.min(9998, Math.max(now.getUTCFullYear() + 1, earliest))
  for (let year = earliest; year <= maxYear; year++) {
    for (const dueOn of plannerVersionDueDates(versions, year)) {
      if (dueOn > today) return { status: latestPast ? 'completed' : 'pending', dueOn }
      if (!completed.has(dueOn)) return { status: dueOn < today ? 'overdue' : 'pending', dueOn }
      latestPast = dueOn
    }
  }
  return { status: latestPast ? 'completed' : 'pending', dueOn: null }
}
