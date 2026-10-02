import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, getDocs, query, where } from "firebase/firestore"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { Warehouse, Item, calculateItemStatus, fetchMasterData } from "./masterItems/masterItemsFetcher"

export type { Warehouse, Item }

export function useMasterItems() {
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)

  const fetchInitialData = useCallback(async () => {
    if (!appUser?.company_code) return
    setLoading(true)
    try {
      const { warehouses: whData, items: itemData } = await fetchMasterData(appUser.company_code)
      setWarehouses(whData)
      setItems(itemData)
    } catch (err) {
      console.error(err)
      toast.error("데이터 로딩 중 오류가 발생했습니다.")
    } finally {
      setLoading(false)
    }
  }, [appUser?.company_code])

  useEffect(() => {
    if (appUser?.company_code) {
      fetchInitialData()
    }
  }, [appUser?.company_code, fetchInitialData])

  const calculateStatus = (qty: number, safety: number) => {
    return calculateItemStatus(qty, safety)
  }

  const addItem = async (
    warehouseId: string,
    name: string,
    sku: string,
    unit: string,
    safetyStock: number,
    price: number,
    packUnit?: string | null,
    packSize?: number | null
  ) => {
    if (!appUser?.company_code || !warehouseId) return false
    const company_code = appUser.company_code

    try {
      const itemsRef = collection(db, "Companies", company_code, "Lists", warehouseId, "Items")
      const q = query(itemsRef, where("sku_code", "==", sku))
      const dupSnap = await getDocs(q)

      if (!dupSnap.empty) {
        toast.error("해당 창고에 이미 등록된 동일 바코드/SKU가 존재합니다!")
        return false
      }

      const payload: Record<string, unknown> = {
        company_code,
        listId: warehouseId,
        folderId: 'unassigned',
        item_name: name,
        sku_code: sku,
        quantity: 0,
        unit,
        safety_stock: safetyStock,
        price,
      }
      if (packUnit && packSize) {
        payload.pack_unit = packUnit
        payload.pack_size = Number(packSize)
      } else if (packUnit === null && packSize === null) {
        payload.pack_unit = null
        payload.pack_size = null
      }

      const res = await apiFetch('/api/inventory/items', {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '품목 등록 실패')
      }

      toast.success("신규 품목 마스터가 등록되었습니다.")
      await fetchInitialData()
      return true
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "품목 등록 중 오류가 발생했습니다.")
      return false
    }
  }

  const editItem = async (
    item: Item,
    name: string,
    sku: string,
    unit: string,
    safetyStock: number,
    price: number,
    packUnit?: string | null,
    packSize?: number | null
  ) => {
    if (!appUser?.company_code) return false
    try {
      const company_code = appUser.company_code

      const updateData: Record<string, unknown> = {
        item_name: name,
        sku_code: sku,
        unit,
        safety_stock: Number(safetyStock) || 0,
        price: Number(price) || 0,
        status: calculateItemStatus(item.quantity, Number(safetyStock) || 0)
      }
      if (packUnit && packSize) {
        updateData.pack_unit = packUnit
        updateData.pack_size = Number(packSize)
      } else if (packUnit === null && packSize === null) {
        updateData.pack_unit = null
        updateData.pack_size = null
      }

      const res = await apiFetch('/api/inventory/items', {
        method: 'PUT',
        body: JSON.stringify({
          company_code,
          listId: item.listId,
          itemId: item.id,
          updateData
        })
      })

      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '품목 수정 실패')
      }

      toast.success("품목 마스터 정보가 수정되었습니다.")
      await fetchInitialData()
      return true
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "품목 수정 중 오류가 발생했습니다.")
      return false
    }
  }

  const deleteItem = async (item: Item) => {
    if (!appUser?.company_code) return false
    if (!confirm(`정말로 [${item.item_name}] 품목 마스터를 삭제하시겠습니까? 관련 재고 정보가 모두 사라집니다.`)) return false

    try {
      const company_code = appUser.company_code

      const res = await apiFetch('/api/inventory/items', {
        method: 'DELETE',
        body: JSON.stringify({
          company_code,
          listId: item.listId,
          itemId: item.id
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '품목 삭제 실패')
      }
      toast.success("품목 마스터가 삭제되었습니다.")
      await fetchInitialData()
      return true
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "품목 삭제 중 오류가 발생했습니다.")
      return false
    }
  }

  return {
    warehouses,
    items,
    loading,
    refresh: fetchInitialData,
    addItem,
    editItem,
    deleteItem
  }
}
