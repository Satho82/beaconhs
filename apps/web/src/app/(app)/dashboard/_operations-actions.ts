'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { userDashboardLayouts } from '@beaconhs/db/schema'
import { requireRequestContext } from '@/lib/auth'
import { setActiveHospitalityProperty } from '@/lib/hospitality/property-context-actions'
import { widgetPreferences, widgets, type WidgetId } from './_operations-widgets'

const inputSchema = z
  .array(
    z.object({
      id: z.enum(Object.keys(widgets) as [WidgetId, ...WidgetId[]]),
      enabled: z.boolean(),
    }),
  )
  .max(Object.keys(widgets).length)

export async function saveOperationsPreferences(input: unknown) {
  const ctx = await requireRequestContext()
  if (!ctx.membership || ctx.impersonation || ctx.apiKey) return false
  const parsed = inputSchema.nullable().safeParse(input)
  if (!parsed.success) return false
  const table = userDashboardLayouts
  const where = and(eq(table.tenantId, ctx.tenantId), eq(table.userId, ctx.userId))
  try {
    await ctx.db(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`dashboard:${ctx.tenantId}:${ctx.userId}`}, 0))`,
      )
      if (!parsed.data) {
        await tx
          .update(table)
          .set({ layout: sql`${table.layout} - 'operationsWidgets'`, updatedAt: new Date() })
          .where(where)
        return
      }
      const operationsWidgets = widgetPreferences(parsed.data)
      await tx
        .insert(table)
        .values({
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          layout: { widgets: [], operationsWidgets },
          isCustomised: false,
        })
        .onConflictDoUpdate({
          target: [table.tenantId, table.userId],
          set: {
            layout: sql`jsonb_set(${table.layout}, '{operationsWidgets}', ${JSON.stringify(operationsWidgets)}::jsonb)`,
            updatedAt: new Date(),
          },
        })
    })
  } catch {
    return false
  }
  revalidatePath('/dashboard')
  return true
}

export async function openDashboardProperty(form: FormData) {
  const property = form.get('property')
  if (typeof property !== 'string') return
  const result = await setActiveHospitalityProperty(property)
  if (result.ok) redirect('/dashboard')
}
