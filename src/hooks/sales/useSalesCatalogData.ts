import { useCallback, useEffect, useState } from 'react'
import { v2List } from '@/lib/v2/client'

interface UseSalesCatalogDataOptions {
  appUser?: any
  currentViewBranchId?: string | null | undefined
}

export function useSalesCatalogData({ appUser, currentViewBranchId }: UseSalesCatalogDataOptions) {
  const [allItems, setAllItems] = useState<any[]>([])
  const [clients, setClients] = useState<any[]>([])
  const [collections, setCollections] = useState<any[]>([])

  const loadCollections = useCallback(async () => {
    try {
      const res = await v2List<any>('sales-orders', { limit: 50 })
      setCollections(res.rows || [])
    } catch (err) {
      console.error('Failed to load collections', err)
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadData() {
      try {
        const [partiesRes, itemsRes] = await Promise.all([
          v2List<any>('parties', { limit: 100 }),
          v2List<any>('items', { limit: 100 }),
        ])
        if (!active) return

        setClients(
          (partiesRes.rows || []).map((row: any) => ({
            id: row.id,
            name: row.trade_name || row.legal_name || row.party_code || '고객사',
            email: row.email || '',
          }))
        )

        setAllItems(
          (itemsRes.rows || []).map((row: any) => ({
            id: row.id,
            list_id: row.id,
            list_name: row.name,
            sku: row.sku,
            item_name: row.name,
            unit_price: Number(row.standard_cost ?? 0),
            price: Number(row.standard_cost ?? 0),
          }))
        )
      } catch (err) {
        console.error('Failed to load sales catalog data', err)
      }
    }

    void loadData()
    void loadCollections()

    return () => {
      active = false
    }
  }, [appUser, currentViewBranchId, loadCollections])

  return { allItems, clients, collections, loadCollections }
}
