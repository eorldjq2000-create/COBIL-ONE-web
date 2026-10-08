import { db } from "@/lib/firebase"
import { collection, getDocs, query, where } from "firebase/firestore"
import { getScopedDocs } from "@/lib/branch/clientScope"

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
  qc_hold_qty?: number
  available?: number
}

export const calculateItemStatus = (qty: number, safety: number): "정상" | "부족" | "품절" => {
  if (qty === 0) return "품절"
  if (qty < safety) return "부족"
  return "정상"
}

export async function fetchMasterData(company_code: string): Promise<{ warehouses: Warehouse[]; items: Item[] }> {
  const listsRef = query(
    collection(db, "Companies", company_code, "Inventory_Lists"),
    where("is_deleted", "==", false)
  )
  const listsSnap = await getScopedDocs(listsRef)
  const warehouseData: Warehouse[] = listsSnap.docs.map(d => ({
    id: d.id,
    list_name: d.data().list_name || "이름 없음"
  }))

  const allItems: Item[] = []
  await Promise.all(
    warehouseData.map(async (wh) => {
      const itemsRef = collection(db, "Companies", company_code, "Lists", wh.id, "Items")
      const itemsSnap = await getDocs(itemsRef)
      itemsSnap.docs.forEach(d => {
        const data = d.data()
        if (data.is_deleted === true) return
        const quantity = data.quantity ?? 0
        const qc_hold_qty = Number(data.qc_hold_qty || 0)
        allItems.push({
          id: d.id,
          listId: wh.id,
          listName: wh.list_name,
          item_name: data.item_name || "",
          sku_code: data.sku_code || "",
          quantity,
          qc_hold_qty,
          available: Math.max(0, quantity - qc_hold_qty),
          unit: data.unit || "개",
          safety_stock: data.safety_stock ?? 10,
          status: data.status || "정상",
          price: data.price ?? 0
        })
      })
    })
  )

  return { warehouses: warehouseData, items: allItems }
}
