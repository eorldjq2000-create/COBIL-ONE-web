import { db } from '@/lib/firebase'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { isCompanyWideScope, getViewableBranchSet } from '@/utils/permissions'
import dayjs from 'dayjs'
import { AppUser } from '@/contexts/AuthContext'
import { isHqBranch } from '@/lib/branch/isHqBranch'
import { getScopedDocs, getClientBranchScope } from '@/lib/branch/clientScope'

export async function fetchProductionData({
  appUser,
  currentViewBranchId,
  targetMonth
}: {
  appUser: AppUser | null
  currentViewBranchId: string | null
  targetMonth: string
}) {
  if (!appUser?.company_code) return null
  const cc = appUser.company_code

  const startDate = dayjs(`${targetMonth}-01`).toDate()
  const endDate = dayjs(`${targetMonth}-01`).add(1, 'month').toDate()

  const [whSnap, bomSnap, orderRangeSnap, orderActiveSnap] = await Promise.all([
    getScopedDocs(query(collection(db, 'Companies', cc, 'Inventory_Lists'), where('is_deleted', '==', false))),
    getScopedDocs(collection(db, 'Companies', cc, 'BOM')),
    getScopedDocs(query(collection(db, 'Companies', cc, 'ProductionOrders'), where('created_at', '>=', startDate), where('created_at', '<', endDate))),
    getScopedDocs(query(collection(db, 'Companies', cc, 'ProductionOrders'), where('status', 'in', ['PLANNED', 'IN_PROGRESS'])), { baseDisjunctions: 2 })
  ])

  let fetchedWarehouses: any[] = whSnap.docs.map(d => {
    const data = d.data() as any
    const branchId = data.branch_id || '공통'
    const displayName = `[${branchId}] ${data.list_name}`
    return { id: d.id, name: displayName, ...data, branch_id: branchId }
  })

  const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role)
  const isHQView = !currentViewBranchId || currentViewBranchId === 'ALL' || isHqBranch(currentViewBranchId)

  if (getClientBranchScope() === 'ALL') {
    if (!isMaster || !isHQView) {
      if (isMaster) {
        fetchedWarehouses = fetchedWarehouses.filter(w =>
          w.branch_id === '공통' || w.branch_id === currentViewBranchId
        )
      } else {
        const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches)
        fetchedWarehouses = fetchedWarehouses.filter(w =>
          w.branch_id === '공통' || (viewable !== 'ALL' && viewable.has(w.branch_id))
        )
      }
    }
  }

  const getPriority = (branchId: string) => {
    if (branchId === '공통' || branchId === '공용') return 1
    if (isHqBranch(branchId)) return 2
    return 3
  }

  fetchedWarehouses.sort((a, b) => {
    const pA = getPriority(a.branch_id)
    const pB = getPriority(b.branch_id)
    if (pA !== pB) return pA - pB
    if (pA === 3 && a.branch_id !== b.branch_id) {
      return a.branch_id.localeCompare(b.branch_id)
    }
    const aName = a.name.split('] ')[1] || a.name
    const bName = b.name.split('] ')[1] || b.name
    return aName.localeCompare(bName)
  })

  const bomsData = bomSnap.docs.map(d => ({ id: d.id, ...d.data() }))
  bomsData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0))

  const orderMap = new Map<string, any>()
  orderRangeSnap.docs.forEach(d => orderMap.set(d.id, { id: d.id, ...d.data() }))
  orderActiveSnap.docs.forEach(d => orderMap.set(d.id, { id: d.id, ...d.data() }))

  let ordersData = Array.from(orderMap.values())
  ordersData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0))

  if (getClientBranchScope() === 'ALL') {
    const isDirectorOrAbove = isCompanyWideScope(appUser?.rank, appUser?.role)
    if (!isDirectorOrAbove) {
      const viewableSet = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches)
      const viewableWIds = fetchedWarehouses.filter(w => !w.branch_id || w.branch_id === 'ALL' || (viewableSet !== 'ALL' && viewableSet.has(w.branch_id))).map((w: any) => w.id)
      if (viewableWIds.length > 0) ordersData = ordersData.filter(o => viewableWIds.includes(o.warehouse_id))
    }
  }

  return {
    warehouses: fetchedWarehouses,
    boms: bomsData,
    orders: ordersData
  }
}
