import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { DEMO_COLLECTIONS, DEMO_SALES_ORDERS } from '@/lib/demoData'
import { normalizeSalesOrder } from '@/lib/sales/salesAggregation'

interface UseClientReceivablesOptions {
  clients: any[]
  collections: any[]
  company_code: string | undefined
  isDemoMode: boolean
  salesOrders: any[]
}

export function useClientReceivables({
  clients,
  collections,
  company_code,
  isDemoMode,
  salesOrders,
}: UseClientReceivablesOptions) {
  const previousMonth = useMemo(() => {
    const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const year = kstDate.getUTCFullYear()
    const month = kstDate.getUTCMonth() + 1
    const previousYear = month === 1 ? year - 1 : year
    const previousMonthNumber = month === 1 ? 12 : month - 1
    return `${previousYear}-${String(previousMonthNumber).padStart(2, '0')}`
  }, [])

  const { data: snapshotData } = useQuery({
    queryKey: ['sales_snapshot', company_code, previousMonth],
    queryFn: async () => {
      if (!company_code) return null
      const snapshot = await getDoc(doc(db, 'Companies', company_code, 'sales_snapshots', previousMonth))
      return snapshot.exists() ? snapshot.data() : null
    },
    enabled: !!company_code,
    staleTime: 5 * 60 * 1000,
  })

  return useMemo(() => {
    const receivablesByClient: Record<string, { totalSales: number; totalCollected: number }> = {}
    if (snapshotData?.cumulative_client_balances) {
      Object.entries(snapshotData.cumulative_client_balances).forEach(([clientName, data]: [string, any]) => {
        receivablesByClient[clientName] = {
          totalSales: data.totalSales,
          totalCollected: data.totalCollected,
        }
      })
    }

    clients.forEach(client => {
      if (!receivablesByClient[client.name]) {
        receivablesByClient[client.name] = { totalSales: 0, totalCollected: 0 }
      }
    })

    const effectiveSalesOrders = isDemoMode ? [...DEMO_SALES_ORDERS, ...salesOrders] : salesOrders
    const effectiveCollections = isDemoMode ? [...DEMO_COLLECTIONS, ...collections] : collections
    effectiveSalesOrders.forEach(order => {
      const normalized = normalizeSalesOrder(order)
      if (normalized.isEligible) {
        const clientName = normalized.clientName
        if (!receivablesByClient[clientName]) {
          receivablesByClient[clientName] = { totalSales: 0, totalCollected: 0 }
        }
        receivablesByClient[clientName].totalSales += normalized.amount
      }
    })
    effectiveCollections.forEach(collectionRecord => {
      const clientName = collectionRecord.client || '기타'
      if (!receivablesByClient[clientName]) {
        receivablesByClient[clientName] = { totalSales: 0, totalCollected: 0 }
      }
      receivablesByClient[clientName].totalCollected += collectionRecord.amount || 0
    })

    return Object.entries(receivablesByClient)
      .map(([name, amounts]) => ({
        name,
        totalSales: amounts.totalSales,
        totalCollected: amounts.totalCollected,
        receivable: amounts.totalSales - amounts.totalCollected,
      }))
      .sort((left, right) => right.receivable - left.receivable)
  }, [clients, collections, isDemoMode, salesOrders, snapshotData])
}
