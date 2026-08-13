import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, getDocs, query, where } from "firebase/firestore"
// query/where는 SKU 중복 체크에서만 사용
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"

export interface Warehouse {
  id: string
  list_name: string
}

export interface Item {
  id: string
  listId: string
  listName: string
  item_name: string
  sku_code: string
  quantity: number
  unit: string
  safety_stock: number
  status: "정상" | "부족" | "품절"
  price?: number
}

export function useMasterItems() {
  const { appUser } = { appUser: null, ...useAuth() }
  const apiFetch = useApiClient()
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (appUser?.company_code) {
      fetchInitialData()
    }
  }, [appUser?.company_code])

  const fetchInitialData = async () => {
    if (!appUser?.company_code) return
    setLoading(true)
    try {
      const company_code = appUser.company_code
      
      const listsRef = query(
        collection(db, "Companies", company_code, "Inventory_Lists"),
        where("is_deleted", "==", false)
      )
      const listsSnap = await getDocs(listsRef)
      const warehouseData: Warehouse[] = listsSnap.docs.map(d => ({
        id: d.id,
        list_name: d.data().list_name || "이름 없음"
      }))
      setWarehouses(warehouseData)

      const allItems: Item[] = []
      await Promise.all(
        warehouseData.map(async (wh) => {
          const itemsRef = collection(db, "Companies", company_code, "Lists", wh.id, "Items")
          // Firestore != 쿼리는 필드가 없는 문서를 제외하므로 사용 불가.
          // 전체 조회 후 클라이언트 필터(아래 forEach)만으로 소프트삭제 처리.
          const itemsSnap = await getDocs(itemsRef)
          itemsSnap.docs.forEach(d => {
            const data = d.data()
            // 클라이언트 측 이중 방어: is_deleted 필드가 true이면 건너뜀
            if (data.is_deleted === true) return
            allItems.push({
              id: d.id,
              listId: wh.id,
              listName: wh.list_name,
              item_name: data.item_name || "",
              sku_code: data.sku_code || "",
              quantity: data.quantity ?? 0,
              unit: data.unit || "개",
              safety_stock: data.safety_stock ?? 10,
              status: data.status || "정상",
              price: data.price ?? 0
            })
          })
        })
      )
      setItems(allItems)
    } catch (err) {
      console.error(err)
      toast.error("데이터 로딩 중 오류가 발생했습니다.")
    } finally {
      setLoading(false)
    }
  }

  const calculateStatus = (qty: number, safety: number) => {
    if (qty === 0) return "품절"
    if (qty < safety) return "부족"
    return "정상"
  }

  const addItem = async (warehouseId: string, name: string, sku: string, unit: string, safetyStock: number, price: number) => {
    if (!appUser?.company_code || !warehouseId) return false
    const company_code = appUser.company_code

    try {
      // SKU 중복 체크는 읽기라서 클라이언트에서 그대로 수행
      const itemsRef = collection(db, "Companies", company_code, "Lists", warehouseId, "Items")
      const q = query(itemsRef, where("sku_code", "==", sku))
      const dupSnap = await getDocs(q)

      if (!dupSnap.empty) {
        toast.error("해당 창고에 이미 등록된 동일 바코드/SKU가 존재합니다!")
        return false
      }

      // 실제 쓰기는 API로 위임
      const res = await apiFetch('/api/inventory/items', {
        method: 'POST',
        body: JSON.stringify({
          company_code,
          listId: warehouseId,
          folderId: 'unassigned',
          item_name: name,
          sku_code: sku,
          quantity: 0,
          unit,
          safety_stock: safetyStock,
          price
        })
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

  const editItem = async (item: Item, name: string, sku: string, unit: string, safetyStock: number, price: number) => {
    if (!appUser?.company_code) return false
    try {
      const company_code = appUser.company_code

      const res = await apiFetch('/api/inventory/items', {
        method: 'PUT',
        body: JSON.stringify({
          company_code,
          listId: item.listId,
          itemId: item.id,
          updateData: {
            item_name: name,
            sku_code: sku,
            unit,
            safety_stock: Number(safetyStock) || 0,
            price: Number(price) || 0,
            status: calculateStatus(item.quantity, Number(safetyStock) || 0)
          }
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

      // 기존 API의 DELETE는 is_deleted: true 소프트 삭제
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
