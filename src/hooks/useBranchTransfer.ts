"use client"

import { useState, useEffect } from "react"
import { collection, query, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { Branch, Product, TransferLog } from "./branch-transfer/types"
import { useBranchTransferSubscriptions } from "./branch-transfer/useBranchTransferSubscriptions"

export type { Branch, Product, TransferLog }

export function useBranchTransfer() {
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const [fromBranch, setFromBranch] = useState<string>("")
  const [toBranch, setToBranch] = useState<string>("")
  
  const [searchTerm, setSearchTerm] = useState("")
  const [products, setProducts] = useState<Product[]>([])
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [transferAmount, setTransferAmount] = useState<number>(0)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [logSearch, setLogSearch] = useState("")
  const [logMonth, setLogMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [logSortCol, setLogSortCol] = useState<"created_at" | "product_name" | "amount">("created_at")
  const [logSortDir, setLogSortDir] = useState<"asc" | "desc">("desc")

  const { branches, logs } = useBranchTransferSubscriptions(appUser, currentViewBranchId, logMonth)

  // 출발 지점이 변경되면 해당 지점의 상품을 검색할 준비를 함 (자동 검색 또는 빈 배열)
  useEffect(() => {
    setSelectedProduct(null)
    setTransferAmount(0)
    if (fromBranch) {
      handleSearch()
    } else {
      setProducts([])
    }
  }, [fromBranch])

  const handleSearch = async () => {
    if (!appUser?.company_code || !fromBranch) return
    
    try {
      const q = query(
        collection(db, "Companies", appUser.company_code, "Lists", fromBranch, "Items")
      )
      const snap = await getDocs(q)
      let fetched = snap.docs.map(doc => ({
        item_id: doc.id,
        ...doc.data()
      })) as Product[]

      if (searchTerm) {
        fetched = fetched.filter(p => 
          p.item_name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
          p.sku_code?.includes(searchTerm)
        )
      }
      setProducts(fetched)
    } catch (error) {
      console.error("Error searching products:", error)
      toast.error("상품 검색에 실패했습니다.")
    }
  }

  const executeTransfer = async () => {
    if (!fromBranch || !toBranch || !selectedProduct || transferAmount <= 0) {
      toast.error("모든 필드를 올바르게 입력해주세요.")
      return
    }
    if (fromBranch === toBranch) {
      toast.error("출발 지점과 도착 지점은 같을 수 없습니다.")
      return
    }
    if (transferAmount > selectedProduct.quantity) {
      toast.error("이동 수량이 현재 재고보다 많습니다.")
      return
    }

    setIsSubmitting(true)

    try {
      const res = await apiFetch('/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromListId: fromBranch,
          toListId: toBranch,
          itemId: selectedProduct.item_id,
          sku_code: selectedProduct.sku_code,
          item_name: selectedProduct.item_name,
          price: selectedProduct.price,
          amount: transferAmount
        })
      })

      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '재고 이동 중 오류가 발생했습니다.')
      }

      toast.success("재고 이동이 완료되었습니다.")
      setTransferAmount(0)
      setSelectedProduct(null)
      handleSearch()
    } catch (error: any) {
      console.error("Transfer failed:", error)
      toast.error(error.message || "재고 이동 중 오류가 발생했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return {
    branches,
    fromBranch,
    setFromBranch,
    toBranch,
    setToBranch,
    searchTerm,
    setSearchTerm,
    products,
    selectedProduct,
    setSelectedProduct,
    transferAmount,
    setTransferAmount,
    isSubmitting,
    logs,
    logSearch,
    setLogSearch,
    logMonth,
    setLogMonth,
    logSortCol,
    setLogSortCol,
    logSortDir,
    setLogSortDir,
    handleSearch,
    executeTransfer
  }
}
