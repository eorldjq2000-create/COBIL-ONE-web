"use client"

import { useState, useEffect } from "react"
import { 
  collection, query, where, getDocs, onSnapshot 
} from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { useApiClient } from "@/lib/apiClient"
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions"

export interface Branch {
  list_id: string
  list_name: string
}

export interface Product {
  item_id: string
  item_name: string
  sku_code: string
  price: number
  quantity: number
  list_id: string
}

export interface TransferLog {
  id: string
  from_list_id: string
  to_list_id: string
  barcode: string
  product_name: string
  amount: number
  status: string
  created_at: any
  created_by_name: string
}

export function useBranchTransfer() {
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const [branches, setBranches] = useState<Branch[]>([])
  const [fromBranch, setFromBranch] = useState<string>("")
  const [toBranch, setToBranch] = useState<string>("")
  
  const [searchTerm, setSearchTerm] = useState("")
  const [products, setProducts] = useState<Product[]>([])
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [transferAmount, setTransferAmount] = useState<number>(0)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [logs, setLogs] = useState<TransferLog[]>([])
  const [logSearch, setLogSearch] = useState("")
  const [logMonth, setLogMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [logSortCol, setLogSortCol] = useState<"created_at" | "product_name" | "amount">("created_at")
  const [logSortDir, setLogSortDir] = useState<"asc" | "desc">("desc")

  useEffect(() => {
    if (!appUser?.company_code) return

    const q = query(
      collection(db, "Companies", appUser.company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    )

    const unsubscribe = onSnapshot(q, (snap) => {
      const fetched = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        const displayName = `[${b}] ${data.list_name}`
        return {
          list_id: doc.id,
          list_name: displayName,
          branch_id: b
        }
      })

      let filteredBranches = fetched
      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        if (isMaster) {
          filteredBranches = fetched.filter(item => 
            item.branch_id === "공통" || item.branch_id === currentViewBranchId
          );
        } else {
          const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
          filteredBranches = fetched.filter(item => 
            item.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(item.branch_id))
          );
        }
      }
      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      filteredBranches.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.list_name.split('] ')[1] || a.list_name;
        const bName = b.list_name.split('] ')[1] || b.list_name;
        return aName.localeCompare(bName);
      });

      setBranches(filteredBranches)
    }, (error) => {
      console.error("Error fetching branches:", error)
      toast.error("지점 목록 실시간 동기화 중 오류가 발생했습니다.")
    })

    return () => unsubscribe()
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  // Fetch Transfer Logs
  useEffect(() => {
    if (!appUser?.company_code) return
    const startDate = new Date(`${logMonth}-01T00:00:00`)
    const endDate = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1)

    const logsQuery = query(
      collection(db, "Companies", appUser.company_code, "Transfer_Logs"),
      where("created_at", ">=", startDate),
      where("created_at", "<", endDate)
    )

    const unsubscribe = onSnapshot(logsQuery, (snapshot) => {
      const fetchedLogs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as TransferLog[]
      setLogs(fetchedLogs)
    })
    return () => unsubscribe()
  }, [appUser?.company_code, logMonth])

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
