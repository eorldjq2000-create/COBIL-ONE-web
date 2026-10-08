import { useCallback, useEffect, useState } from 'react'
import { collection, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { getViewableBranchSet, isCompanyWideScope } from '@/utils/permissions'
import { isHqBranch } from '@/lib/branch/isHqBranch'
import { getScopedDocs, subscribeScoped, getClientBranchScope } from '@/lib/branch/clientScope'

interface UseSalesDashboardDataOptions {
  appUser: any
  currentViewBranchId: string | null | undefined
}

export function useSalesDashboardData({ appUser, currentViewBranchId }: UseSalesDashboardDataOptions) {
  const [salesOrders, setSalesOrders] = useState<any[]>([])
  const [salesOrdersTruncated, setSalesOrdersTruncated] = useState(false)
  const [inventoryOrders, setInventoryOrders] = useState<any[]>([])
  const [inventoryAlarms, setInventoryAlarms] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const getFilterBranch = useCallback((): string | string[] | null => {
    if (isCompanyWideScope(appUser?.rank, appUser?.role)) {
      return currentViewBranchId === 'ALL' || isHqBranch(currentViewBranchId) || !currentViewBranchId
        ? null
        : currentViewBranchId
    }

    const viewableBranches = getViewableBranchSet(
      appUser?.rank,
      appUser?.role,
      appUser?.branch,
      appUser?.custom_permissions?.allowedBranches
    )
    if (viewableBranches === 'ALL') return null

    const branches = Array.from(viewableBranches)
    return branches.length > 1 ? branches : (branches[0] || appUser?.branch || '본사')
  }, [appUser, currentViewBranchId])

  const loadSalesOrders = useCallback(async () => {
    if (!appUser?.company_code) return

    setLoading(true)
    try {
      const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000)
      const year = kstDate.getUTCFullYear()
      const month = kstDate.getUTCMonth() + 1
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`
      const startOfMonthDate = new Date(`${startDate}T00:00:00+09:00`)
      const isScoped = getClientBranchScope() !== 'ALL'
      const filterBranch = isScoped ? null : getFilterBranch()
      let salesOrderQuery = query(
        collection(db, 'Companies', appUser.company_code, 'SalesOrders'),
        where('created_at', '>=', startOfMonthDate)
      )
      if (filterBranch) {
        salesOrderQuery = Array.isArray(filterBranch)
          ? query(salesOrderQuery, where('branch_id', 'in', filterBranch.slice(0, 10)))
          : query(salesOrderQuery, where('branch_id', '==', filterBranch))
      }
      // ponytail: 규칙상 목록 100건 상한 — 월 100건 넘는 고객은 서버 집계 API 로
      salesOrderQuery = query(salesOrderQuery, limit(100))
      const snapshot = await getScopedDocs(salesOrderQuery, { limit: 100 })
      const orders = snapshot.docs.map(document => ({ id: document.id, ...(document.data() as any) }))
      orders.sort((left: any, right: any) =>
        (right.created_at?.toMillis?.() || 0) - (left.created_at?.toMillis?.() || 0)
      )
      setSalesOrders(orders)
      setSalesOrdersTruncated(snapshot.size >= 100)
    } catch (error) {
      console.error(error)
    } finally {
      setLoading(false)
    }
  }, [appUser?.company_code, getFilterBranch])

  const loadInventoryOrders = useCallback(() => {
    if (!appUser?.company_code) return

    const filterBranch = getFilterBranch()
    let inventoryOrderQuery = collection(db, 'Companies', appUser.company_code, 'Orders') as any
    if (filterBranch) {
      inventoryOrderQuery = Array.isArray(filterBranch)
        ? query(inventoryOrderQuery, where('branch_id', 'in', filterBranch.slice(0, 10)))
        : query(inventoryOrderQuery, where('branch_id', '==', filterBranch))
    }

    return onSnapshot(inventoryOrderQuery, (snapshot: any) => {
      const orders = snapshot.docs.map((document: any) => ({ id: document.id, ...document.data() })) as any[]
      orders.sort((left, right) =>
        (right.created_at?.toMillis?.() || 0) - (left.created_at?.toMillis?.() || 0)
      )
      setInventoryOrders(orders)
    })
  }, [appUser?.company_code, getFilterBranch])

  const loadInventoryAlarms = useCallback(() => {
    if (!appUser?.company_code) return

    const isScoped = getClientBranchScope() !== 'ALL'
    const filterBranch = isScoped ? null : getFilterBranch()
    const constraints: any[] = [where('is_alarm', '==', true)]
    if (filterBranch) {
      constraints.push(
        Array.isArray(filterBranch)
          ? where('branch_id', 'in', filterBranch.slice(0, 10))
          : where('branch_id', '==', filterBranch)
      )
    }
    constraints.push(orderBy('created_at', 'desc'), limit(50))

    return subscribeScoped(
      query(collection(db, 'Companies', appUser.company_code, 'Inventory_Transactions'), ...constraints),
      snapshot => {
        const alarms = snapshot.docs.map(document => ({ id: document.id, ...(document.data() as any) }))
        alarms.sort((left: any, right: any) =>
          (right.created_at?.toMillis?.() || 0) - (left.created_at?.toMillis?.() || 0)
        )
        setInventoryAlarms(alarms)
      },
      undefined,
      { orderBy: 'created_at', direction: 'desc', limit: 50 }
    )
  }, [appUser?.company_code, getFilterBranch])

  useEffect(() => {
    if (!appUser?.company_code) return

    void loadSalesOrders()
    const unsubscribeInventoryOrders = loadInventoryOrders()
    const unsubscribeInventoryAlarms = loadInventoryAlarms()
    return () => {
      unsubscribeInventoryOrders?.()
      unsubscribeInventoryAlarms?.()
    }
  }, [appUser?.company_code, loadInventoryAlarms, loadInventoryOrders, loadSalesOrders])

  return { inventoryAlarms, inventoryOrders, loading, loadSalesOrders, salesOrders, salesOrdersTruncated }
}
