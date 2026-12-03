import type { RequestContext } from '@beaconhs/tenant'
import type { ModuleKey } from '@/lib/module-entitlements/catalogue'
import { isTenantModuleEntitled } from '@/lib/module-entitlements/server'
import { ApiError } from './errors'

/** Applies tenant module availability to public API-key requests. */
export async function assertApiModuleEntitled(
  ctx: RequestContext,
  moduleKey: ModuleKey | undefined,
): Promise<void> {
  if (!moduleKey) return
  if (!(await isTenantModuleEntitled(ctx, moduleKey))) {
    throw ApiError.forbidden('This module is not enabled for the tenant.')
  }
}
