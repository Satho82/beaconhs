import 'server-only'

import { eq } from 'drizzle-orm'
import { tenantModuleEntitlements } from '@beaconhs/db/schema'
import type { RequestContext } from '@beaconhs/tenant'
import { assertModuleEntitled, resolveEffectiveModuleKeys } from './policy'
import type { ModuleKey } from './catalogue'

/**
 * Reads effective tenant entitlements using the RequestContext-bound database.
 * This is intentionally not a super-admin read: RLS remains a second line of
 * tenant isolation even if a caller passes a mismatched tenant identifier.
 */
export async function loadEnabledModuleKeys(
  ctx: RequestContext,
  now = new Date(),
): Promise<Set<ModuleKey>> {
  const rows = await ctx.db((tx) =>
    tx
      .select({
        moduleKey: tenantModuleEntitlements.moduleKey,
        state: tenantModuleEntitlements.state,
        effectiveFrom: tenantModuleEntitlements.effectiveFrom,
        effectiveUntil: tenantModuleEntitlements.effectiveUntil,
      })
      .from(tenantModuleEntitlements)
      .where(eq(tenantModuleEntitlements.tenantId, ctx.tenantId)),
  )

  return resolveEffectiveModuleKeys(rows, now)
}

/** Server guard for every protected hospitality route, action, and API handler. */
export async function assertTenantModuleEntitled(
  ctx: RequestContext,
  moduleKey: ModuleKey,
  now = new Date(),
): Promise<void> {
  assertModuleEntitled([...(await loadEnabledModuleKeys(ctx, now))], moduleKey)
}

export async function isTenantModuleEntitled(
  ctx: RequestContext,
  moduleKey: ModuleKey,
  now = new Date(),
): Promise<boolean> {
  return (await loadEnabledModuleKeys(ctx, now)).has(moduleKey)
}
