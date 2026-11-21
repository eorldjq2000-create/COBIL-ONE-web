import { describe, it, expect } from 'vitest'
import { getErpModules } from '../erpModules'
import { getErpCategories } from './categories'
import { resolveItemAccess } from './menuAccess'
import { CategoryItem } from './types'

describe('categories and menuAccess', () => {
  const dummyT = (key: string) => key
  const allModulesEnabled = () => true

  it('contains exactly 8 categories in correct order with approval and collab last', () => {
    const categories = getErpCategories(dummyT, allModulesEnabled)
    expect(categories.length).toBe(8)
    const expectedKeys = [
      'cat-management', 'cat-sales-purchase', 'cat-inventory', 'cat-production',
      'cat-finance', 'cat-hr', 'cat-approval', 'cat-collab'
    ]
    expect(categories.map(c => c.key)).toEqual(expectedKeys)
    expect(categories[6].key).toBe('cat-approval')
    expect(categories[7].key).toBe('cat-collab')
  })

  it('maps all 76 old (module, itemKey) pairs into new tree sources exactly once', () => {
    const oldModules = getErpModules(dummyT, allModulesEnabled)
    const oldPairs: string[] = []
    for (const mod of oldModules) for (const grp of mod.groups || []) for (const itm of grp.items || []) oldPairs.push(`${mod.key}.${itm.key}`)
    expect(oldPairs.length).toBe(93)
    const categories = getErpCategories(dummyT, allModulesEnabled)
    const newSources: string[] = []
    for (const cat of categories) for (const grp of cat.groups || []) for (const itm of grp.items || []) for (const src of itm.sources || []) newSources.push(`${src.module}.${src.itemKey}`)
    expect(newSources.length).toBe(93)
    expect(new Set(newSources).size).toBe(93)
    for (const pair of oldPairs) expect(newSources).toContain(pair)
  })

  it('내 연차는 인사 > 근태·휴가 묶음에 결재 모듈 출처로 들어간다(사원도 보이게)', () => {
    const group = getErpCategories(dummyT, allModulesEnabled).find(c => c.key === 'cat-hr')!.groups.find(g => g.key === 'attendance')!
    expect(group.items.find(i => i.href === '/hr/my-leave')!.sources).toEqual([{ module: 'approval', itemKey: 'my-leave' }])
    expect(group.items.map(i => i.key)).toEqual(['dashboard', 'attendance', 'leave', 'my-leave', 'compliance'])
  })

  it('ensures old href set is a subset of new href set', () => {
    const oldModules = getErpModules(dummyT, allModulesEnabled)
    const oldHrefs = new Set<string>()
    for (const mod of oldModules) {
      for (const grp of mod.groups || []) {
        for (const itm of grp.items || []) {
          oldHrefs.add(itm.href)
        }
      }
    }

    const categories = getErpCategories(dummyT, allModulesEnabled)
    const newHrefs = new Set<string>()
    for (const cat of categories) {
      for (const grp of cat.groups || []) {
        for (const itm of grp.items || []) {
          newHrefs.add(itm.href)
        }
      }
    }

    for (const href of oldHrefs) {
      expect(newHrefs.has(href)).toBe(true)
    }
  })

  it('preserves team collaboration structure matching old collaboration module', () => {
    const categories = getErpCategories(dummyT, allModulesEnabled)
    const collabCat = categories.find(c => c.key === 'cat-collab')
    expect(collabCat).toBeDefined()
    expect(collabCat?.label).toBe('mod.collaboration')

    const collabGroup = collabCat?.groups[0]
    expect(collabGroup?.key).toBe('collab-group-1')
    expect(collabGroup?.items.map(i => i.key)).toEqual([
      'dashboard', 'tasks', 'branches', 'calendar', 'notice', 'documents', 'helpdesk', 'projects', 'rental'
    ])
  })

  it('configures new bi item with restricted: true and requiredRole', () => {
    const categories = getErpCategories(dummyT, allModulesEnabled)
    const allItems: CategoryItem[] = []
    for (const cat of categories) {
      for (const grp of cat.groups || []) {
        allItems.push(...grp.items)
      }
    }

    const bi = allItems.find(i => i.key === 'bi')
    expect(bi).toBeDefined()
    expect(bi?.sources).toEqual([])
    expect(bi?.restricted).toBe(true)
    expect(bi?.requiredRole).toEqual(['master', 'admin'])
    expect(bi?.href).toBe('/analytics/bi')

    const viewer = allItems.find(i => i.key === 'viewer')
    expect(viewer).toBeUndefined()
    const assets = allItems.find(i => i.key === 'assets')
    expect(assets).toBeUndefined()
  })

  it('resolves item access for killswitch, billing, permission, and role rules', () => {
    const modulesByKey: any = {
      sales: { key: 'sales', label: '영업', enabled: true, permissionKey: 'canViewSales' },
      scm: { key: 'scm', label: 'SCM', enabled: true, permissionKey: 'canViewLogistics' }
    }
    const hasPerm = (user: any, perm: string) => perm === 'canViewSales'
    const item: CategoryItem = {
      key: 'estimates', href: '/orders/estimates', label: '견적',
      sources: [{ module: 'sales', itemKey: 'quotes' }, { module: 'scm', itemKey: 'estimates' }]
    }

    // 1. One of two sources killswitched -> visible
    const resOne = resolveItemAccess(item, {
      modulesByKey, globalMenus: { 'sales_quotes': false },
      appUser: { role: 'staff' }, hasPermission: hasPerm
    })
    expect(resOne.hidden).toBe(false)

    // 2. Both sources killswitched -> hidden
    const resBoth = resolveItemAccess(item, {
      modulesByKey, globalMenus: { 'sales_quotes': false, 'scm_estimates': false },
      appUser: { role: 'staff' }, hasPermission: hasPerm
    })
    expect(resBoth.hidden).toBe(true)

    // 3. No alive source has billing -> 'billing' lock with first module label
    const disabledModules: any = {
      sales: { key: 'sales', label: '영업', enabled: false, permissionKey: 'canViewSales' },
      scm: { key: 'scm', label: 'SCM', enabled: false, permissionKey: 'canViewLogistics' }
    }
    const resNoBilling = resolveItemAccess(item, {
      modulesByKey: disabledModules, globalMenus: {},
      appUser: { role: 'staff' }, hasPermission: hasPerm
    })
    expect(resNoBilling.hidden).toBe(false)
    expect(resNoBilling.lock).toBe('billing')
    expect(resNoBilling.lockLabel).toBe('영업')

    // 4. Has billing but no permission -> 'permission' lock
    const resNoPerm = resolveItemAccess(item, {
      modulesByKey, globalMenus: {},
      appUser: { role: 'staff' }, hasPermission: () => false
    })
    expect(resNoPerm.hidden).toBe(false)
    expect(resNoPerm.lock).toBe('permission')

    // 5. One source no billing, other source has billing and permission -> no lock
    const mixedModules: any = {
      sales: { key: 'sales', label: '영업', enabled: false, permissionKey: 'canViewSales' },
      scm: { key: 'scm', label: 'SCM', enabled: true, permissionKey: 'canViewLogistics' }
    }
    const resMixed = resolveItemAccess(item, {
      modulesByKey: mixedModules, globalMenus: {},
      appUser: { role: 'staff' }, hasPermission: (user: any, perm: string) => perm === 'canViewLogistics'
    })
    expect(resMixed.hidden).toBe(false)
    expect(resMixed.lock).toBeNull()

    // 6. New item for staff role -> 'role' lock
    const newItemAccess = resolveItemAccess(
      { key: 'bi', href: '/analytics/bi', label: 'Enterprise BI', sources: [], restricted: true, requiredRole: ['master', 'admin'] },
      { modulesByKey, globalMenus: {}, appUser: { role: 'staff' }, hasPermission: hasPerm }
    )
    expect(newItemAccess.hidden).toBe(false)
    expect(newItemAccess.lock).toBe('role')
  })

  it('SCM 모듈이 미구매(enabled false)·canViewLogistics 없는 사원도 재고 실사는 잠기지 않는다(창고 모듈 기준)', () => {
    const categories = getErpCategories(dummyT, (id: string) => id !== 'scm')
    const allItems = categories.flatMap(c => (c.groups || []).flatMap(g => g.items))
    const audit = allItems.find(i => i.key === 'inventory-audit')
    expect(audit?.sources).toEqual([{ module: 'warehouse', itemKey: 'inventory-audit' }])

    const modulesByKey: any = {
      warehouse: { key: 'warehouse', label: '창고', enabled: true, permissionKey: 'canViewWarehouse' },
      scm: { key: 'scm', label: 'SCM', enabled: false, permissionKey: 'canViewLogistics' }
    }
    const access = resolveItemAccess(audit!, {
      modulesByKey, globalMenus: {}, appUser: { role: 'staff' },
      hasPermission: (_u: any, p: string) => p === 'canViewWarehouse'
    })
    expect(access.hidden).toBe(false)
    expect(access.lock).toBeNull()
  })
})
