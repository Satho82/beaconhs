import { GeneratedText, GeneratedValue } from '@/i18n/generated'
// Dashboard header: a plain, typographic greeting + tenant summary, with the
// Customise action on the right. Deliberately understated — the card grid
// below carries the visual weight, so the header stays out of the way.

import Link from 'next/link'
import { Settings2 } from 'lucide-react'

export function DashboardHeader({
  greeting,
  tenantSummary,
}: {
  greeting: string
  /** Org rollup ("N people · M incidents"); omitted for self-only viewers. */
  tenantSummary?: string | null
}) {
  return (
    <header className="uv-surface flex flex-wrap items-end justify-between gap-4 border-l-4 border-l-[rgb(var(--color-accent))] p-5 sm:p-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words text-slate-900 lg:text-3xl dark:text-white">
          <GeneratedValue value={greeting} />
        </h1>
        <GeneratedValue
          value={
            tenantSummary ? (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                <GeneratedValue value={tenantSummary} />
              </p>
            ) : null
          }
        />
      </div>
      <Link
        href="/dashboard/customize"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <Settings2 size={14} />
        <GeneratedText id="m_15c087ba59ca55" />
      </Link>
    </header>
  )
}

export function buildGreeting(
  now: Date,
  timeZone: string,
  name: string | null,
  copy: { morning: string; afternoon: string; evening: string },
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now)
  const raw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
  const hour = raw === 24 ? 0 : raw // some platforms emit '24' for midnight
  const stem = hour < 12 ? copy.morning : hour < 17 ? copy.afternoon : copy.evening
  const firstName = firstNameFrom(name)
  return firstName ? `${stem}, ${firstName}` : stem
}

// Display names can arrive as "First Last" or "Last, First" (the employee
// directory convention). Pull the real first name out of either shape.
function firstNameFrom(name: string | null): string | null {
  if (!name) return null
  const trimmed = name.trim()
  const base = trimmed.includes(',') ? (trimmed.split(',')[1] ?? '') : trimmed
  return base.trim().split(/\s+/)[0] || null
}
