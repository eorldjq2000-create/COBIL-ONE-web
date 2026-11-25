import { CategoryItem, ErpModuleDef, ItemAccessResult } from './types'
import { MENU_ITEM_FEATURE, modulesForFeature } from '@/lib/subscription/featureAccess'
import { isLocalInstallMode } from '@/lib/local/localMode'

export interface ResolveItemAccessContext {
  modulesByKey: Record<string, ErpModuleDef>
  globalMenus: Record<string, boolean>
  appUser: any
  hasPermission: (user: any, permissionKey: any) => boolean
}

export function resolveItemAccess(
  item: CategoryItem,
  context: ResolveItemAccessContext
): ItemAccessResult {
  const { modulesByKey, globalMenus, appUser, hasPermission } = context

  // 1. New item without old module sources
  if (!item.sources || item.sources.length === 0) {
    if (globalMenus && globalMenus['new_' + item.key] === false) {
      return { hidden: true, lock: null }
    }
    if (item.restricted) {
      const reqRoles = item.requiredRole || []
      const userRole = appUser?.role || 'staff'
      if (reqRoles.length > 0 && !reqRoles.includes(userRole)) {
        return { hidden: false, lock: 'role', lockLabel: item.label }
      }
    }
    return { hidden: false, lock: null }
  }

  // 2. Regular item: check killswitch for all sources
  const aliveSources = item.sources.filter(source => {
    if (!globalMenus) return true
    if (globalMenus[source.module] === false) return false
    if (globalMenus[`${source.module}_${source.itemKey}`] === false) return false
    return true
  })

  if (aliveSources.length === 0) {
    return { hidden: true, lock: null }
  }

  // 3. Billing lock check
  const isSourceEnabled = (source: { module: string; itemKey: string }) => {
    if (modulesByKey[source.module]?.enabled === true) return true
    const feat = MENU_ITEM_FEATURE[`${source.module}.${source.itemKey}`]
    if (feat) {
      return modulesForFeature(feat).some(m => modulesByKey[m]?.enabled === true)
    }
    return false
  }

  const localMode = isLocalInstallMode()
  const billingSources = localMode ? aliveSources : aliveSources.filter(isSourceEnabled)

  if (billingSources.length === 0) {
    const firstModule = modulesByKey[aliveSources[0].module]
    return { hidden: false, lock: 'billing', lockLabel: firstModule?.label || '' }
  }

  // 4. Permission lock check
  const permissionSources = billingSources.filter(source => {
    if (modulesByKey[source.module]?.enabled !== true) {
      const feat = MENU_ITEM_FEATURE[`${source.module}.${source.itemKey}`]
      if (feat) {
        const enabledFeatureMods = modulesForFeature(feat)
          .map(m => modulesByKey[m])
          .filter(m => m?.enabled === true)
        if (enabledFeatureMods.length > 0) {
          return enabledFeatureMods.some(m => !m.permissionKey || hasPermission(appUser, m.permissionKey))
        }
      }
    }
    const mod = modulesByKey[source.module]
    if (!mod?.permissionKey) return true
    return hasPermission(appUser, mod.permissionKey)
  })

  if (permissionSources.length === 0) {
    return { hidden: false, lock: 'permission', lockLabel: item.label }
  }

  // 5. Restricted role check
  if (item.restricted) {
    const reqRoles = item.requiredRole || []
    const userRole = appUser?.role || 'staff'
    if (reqRoles.length > 0 && !reqRoles.includes(userRole)) {
      return { hidden: false, lock: 'role', lockLabel: item.label }
    }
  }

  return { hidden: false, lock: null }
}
