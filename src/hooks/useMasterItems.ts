import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, deleteDoc } from "firebase/firestore"
import { toast } from "sonner"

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
      const companyCode = appUser.company_code
      
      const listsRef = collection(db, "Companies", companyCode, "Lists")
      const listsSnap = await getDocs(listsRef)
      const warehouseData: Warehouse[] = listsSnap.docs.map(d => ({
        id: d.id,
        list_name: d.data().list_name || "이름 없음"
      }))
      setWarehouses(warehouseData)

      const allItems: Item[] = []
      await Promise.all(
        warehouseData.map(async (wh) => {
          const itemsRef = collection(db, "Companies", companyCode, "Lists", wh.id, "Items")
          const itemsSnap = await getDocs(itemsRef)
          itemsSnap.docs.forEach(d => {
            const data = d.data()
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
    const companyCode = appUser.company_code

    try {
      const itemsRef = collection(db, "Companies", companyCode, "Lists", warehouseId, "Items")
      const q = query(itemsRef, where("sku_code", "==", sku))
      const dupSnap = await getDocs(q)

      if (!dupSnap.empty) {
        toast.error("해당 창고에 이미 등록된 동일 바코드/SKU가 존재합니다!")
        return false
      }

      await addDoc(itemsRef, {
        company_code: companyCode,
        folder_id: "unassigned",
        item_name: name,
        sku_code: sku,
        quantity: 0,
        unit,
        safety_stock: Number(safetyStock) || 0,
        price: Number(price) || 0,
        status: "품절",
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
        created_by: appUser.uid
      })

      toast.success("신규 품목 마스터가 등록되었습니다.")
      await fetchInitialData()
      return true
    } catch (err) {
      console.error(err)
      toast.error("품목 등록 중 오류가 발생했습니다.")
      return false
    }
  }

  const editItem = async (item: Item, name: string, sku: string, unit: string, safetyStock: number, price: number) => {
    if (!appUser?.company_code) return false
    try {
      const companyCode = appUser.company_code
      const itemRef = doc(db, "Companies", companyCode, "Lists", item.listId, "Items", item.id)

      await updateDoc(itemRef, {
        item_name: name,
        sku_code: sku,
        unit,
        safety_stock: Number(safetyStock) || 0,
        price: Number(price) || 0,
        status: calculateStatus(item.quantity, Number(safetyStock) || 0),
        updated_at: serverTimestamp()
      })

      toast.success("품목 마스터 정보가 수정되었습니다.")
      await fetchInitialData()
      return true
    } catch (err) {
      console.error(err)
      toast.error("품목 수정 중 오류가 발생했습니다.")
      return false
    }
  }

  const deleteItem = async (item: Item) => {
    if (!appUser?.company_code) return false
    if (!confirm(`정말로 [${item.item_name}] 품목 마스터를 삭제하시겠습니까? 관련 재고 정보가 모두 사라집니다.`)) return false

    try {
      const companyCode = appUser.company_code
      const itemRef = doc(db, "Companies", companyCode, "Lists", item.listId, "Items", item.id)
      await deleteDoc(itemRef)

      toast.success("품목 마스터가 삭제되었습니다.")
      await fetchInitialData()
      return true
    } catch (err) {
      console.error(err)
      toast.error("품목 삭제 중 오류가 발생했습니다.")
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
