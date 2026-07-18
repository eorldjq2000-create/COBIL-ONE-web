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
  const { appUser } = useAuth()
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

    const fetchBranches = async () => {
      try {
        const q = query(
          collection(db, "Companies", appUser.company_code, "Inventory_Lists"),
          where("is_deleted", "==", false)
        )
        const snap = await getDocs(q)
        const fetched = snap.docs.map(doc => ({
          list_id: doc.id,
          list_name: doc.data().list_name,
          branch_id: doc.data().branch_id || null
        }))
        fetched.sort((a, b) => a.list_name.localeCompare(b.list_name))

        const isHQAuth = appUser.role === 'master' || appUser.role === 'admin' || appUser.branch === 'HQ' || appUser.branch === '본사' || appUser.custom_permissions?.canViewAllBranches
        const filteredBranches = fetched.filter(item => {
          // 1. 매핑 지점이 없으면 공용 창고 -> 모든 직원이 다 조회 가능
          if (!item.branch_id) return true
          // 2. 본사 소속 및 대표/마스터 권한은 전부 조회 가능
          if (isHQAuth) return true
          // 3. 지사 사용자는 자기 지점과 매핑된 창고만 조회 가능
          return item.branch_id === appUser.branch || item.list_name === appUser.branch
        })

        setBranches(filteredBranches)
      } catch (error) {
        console.error("Error fetching branches:", error)
        toast.error("지점 목록을 불러오지 못했습니다.")
      }
    }
    fetchBranches()
  }, [appUser?.company_code, appUser?.branch, appUser?.role, appUser?.custom_permissions])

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
