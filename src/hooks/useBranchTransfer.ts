"use client"

import { useState, useEffect } from "react"
import { 
  collection, query, where, getDocs, doc, 
  runTransaction, serverTimestamp, onSnapshot 
} from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"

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
      try {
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
        const isMaster = appUser?.rank === "대표" || appUser?.role === "master"
        const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ"
        
        if (!isMaster || !isHQView) {
          const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통")
          filteredBranches = fetched.filter(item => 
            item.branch_id === "공통" || item.branch_id === filterBranch
          )
        }
        
        const getPriority = (branchId: string) => {
          if (branchId === '공통' || branchId === '공용') return 1
          if (branchId === '본사' || branchId === 'HQ') return 2
          return 3
        }

        filteredBranches.sort((a, b) => {
          const pA = getPriority(a.branch_id)
          const pB = getPriority(b.branch_id)
          if (pA !== pB) return pA - pB
          if (pA === 3 && a.branch_id !== b.branch_id) {
            return a.branch_id.localeCompare(b.branch_id)
          }
          const aName = a.list_name.split('] ')[1] || a.list_name
          const bName = b.list_name.split('] ')[1] || b.list_name
          return aName.localeCompare(bName)
        })

        setBranches(filteredBranches)
      } catch (error) {
        console.error("Error processing branches:", error)
        toast.error("지점 목록을 불러오지 못했습니다.")
      }
    }, (error) => {
      console.error("Error fetching branches:", error)
      toast.error("지점 목록 실시간 동기화에 실패했습니다.")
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
      await runTransaction(db, async (transaction) => {
        const sourceItemRef = doc(db, "Companies", appUser!.company_code, "Lists", fromBranch, "Items", selectedProduct.item_id)
        const sourceDoc = await transaction.get(sourceItemRef)
        
        if (!sourceDoc.exists()) {
          throw new Error("출발 창고에 해당 상품이 존재하지 않습니다.")
        }
        
        const currentQty = sourceDoc.data().quantity || 0
        if (currentQty < transferAmount) {
          throw new Error(`재고가 부족합니다. (현재 재고: ${currentQty})`)
        }

        const destQuery = query(
          collection(db, "Companies", appUser!.company_code, "Lists", toBranch, "Items"),
          where("sku_code", "==", selectedProduct.sku_code)
        )
        const destDocs = await getDocs(destQuery)
        
        // 2. 목적지 증가 (있으면 update, 없으면 set)
        if (!destDocs.empty) {
          const destItemDoc = destDocs.docs[0]
          const destItemRef = doc(db, "Companies", appUser!.company_code, "Lists", toBranch, "Items", destItemDoc.id)
          const destItemSnap = await transaction.get(destItemRef)
          
          if (destItemSnap.exists()) {
            transaction.update(destItemRef, {
              quantity: (destItemSnap.data().quantity || 0) + transferAmount,
              updated_at: serverTimestamp()
            })
          }
        } else {
          // 목적지 창고에 아예 없는 상품이면 새로 생성
          const newItemRef = doc(collection(db, "Companies", appUser!.company_code, "Lists", toBranch, "Items"))
          transaction.set(newItemRef, {
            item_name: selectedProduct.item_name,
            sku_code: selectedProduct.sku_code,
            price: selectedProduct.price || 0,
            quantity: transferAmount,
            image_url: sourceDoc.data().image_url || "",
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
            created_by: appUser!.uid,
            is_deleted: false
          })
        }

        // 1. 소스 감소
        transaction.update(sourceItemRef, {
          quantity: currentQty - transferAmount,
          updated_at: serverTimestamp()
        })

        // 3. 트랜잭션 로그 기록
        const logRef = doc(collection(db, "Companies", appUser!.company_code, "Transfer_Logs"))
        transaction.set(logRef, {
          from_list_id: fromBranch,
          to_list_id: toBranch,
          barcode: selectedProduct.sku_code || "",
          product_name: selectedProduct.item_name,
          amount: transferAmount,
          status: "COMPLETED",
          created_at: serverTimestamp(),
          created_by: appUser!.uid,
          created_by_name: appUser!.user_name
        })
      })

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
