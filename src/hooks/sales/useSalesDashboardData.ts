import { useCallback, useEffect, useState } from 'react'
import { v2Fetch, v2List } from '@/lib/v2/client'

interface UseSalesDashboardDataOptions {
  appUser?: any
  currentViewBranchId?: string | null | undefined
}

export function useSalesDashboardData({ appUser: _appUser, currentViewBranchId }: UseSalesDashboardDataOptions) {
  const [salesOrders, setSalesOrders] = useState<any[]>([])
  const [salesOrdersTruncated, setSalesOrdersTruncated] = useState(false)
  const [inventoryOrders, setInventoryOrders] = useState<any[]>([])
  const [inventoryAlarms, setInventoryAlarms] = useState<any[]>([])
  const [summary, setSummary] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const loadSalesOrders = useCallback(async () => {
    try {
      setLoading(true)
      const [summaryData, ordersRes] = await Promise.all([
        v2Fetch<any>('/api/v2/sales/summary').catch(() => null),
        v2List<any>('sales-orders', { limit: 100 }),
      ])
      if (summaryData) {
        setSummary(summaryData)
      }
      const mapped = (ordersRes.rows || []).map((row: any) => ({
        id: row.id,
        order_number: row.document_no || `SO-${row.id.substring(0, 8)}`,
        client_name: row.recipient_name || row.party_name || '',
        total_amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),
        amount: Number(row.total_amount_krw ?? row.total_amount ?? 0),
        delivery_date: row.delivery_due_date || '',
        status: row.status || 'PENDING',
        created_at: row.created_at || new Date().toISOString(),
      }))
      setSalesOrders(mapped)
      setSalesOrdersTruncated((ordersRes.rows || []).length >= 100)
    } catch (err) {
      console.error('Failed to load sales dashboard data', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSalesOrders()
  }, [loadSalesOrders, currentViewBranchId])

  return {
    inventoryAlarms,
    inventoryOrders,
    loading,
    loadSalesOrders,
    salesOrders,
    salesOrdersTruncated,
    summary,
  }
}
