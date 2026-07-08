"use client"

import { useState, useEffect } from "react"
import { collection, query, where, getDocs, doc, runTransaction, serverTimestamp, orderBy, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { FolderTree, ArrowRightLeft, Search, Package, AlertTriangle, Clock, ArrowUp, ArrowDown } from "lucide-react"

interface Branch {
  list_id: string
  list_name: string
}

interface Product {
  item_id: string
  item_name: string
  sku_code: string
  price: number
  quantity: number
  list_id: string
}

interface TransferLog {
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

export default function BranchTransferPage() {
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
          list_name: doc.data().list_name
        }))
        fetched.sort((a, b) => a.list_name.localeCompare(b.list_name))
        setBranches(fetched)
      } catch (error) {
        console.error("Error fetching branches:", error)
        toast.error("지점 목록을 불러오지 못했습니다.")
      }
    }
    fetchBranches()
  }, [appUser?.company_code])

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
        const destDocs = await getDocs(destQuery) // transaction 밖에서 read (collection query limitation)
        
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

        // 1. 소스 감소 (모든 read가 끝난 후 실행해야 하므로 위치를 뒤로 이동)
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
      handleSearch() // Refresh stock
    } catch (error: any) {
      console.error("Transfer failed:", error)
      toast.error(error.message || "재고 이동 중 오류가 발생했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6 animate-in fade-in duration-500">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-3">
          <FolderTree className="w-8 h-8 text-blue-500" />
          다중 지점 간 재고 이동
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-2">
          지점(창고) 간 재고를 안전하고 정확하게 이동시킵니다.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800">
        
        {/* From */}
        <div className="space-y-2">
          <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300">출발 지점 (출고)</label>
          <select
            value={fromBranch}
            onChange={(e) => setFromBranch(e.target.value)}
            className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
          >
            <option value="">출발 지점을 선택하세요</option>
            {branches.map(b => (
              <option key={b.list_id} value={b.list_id} disabled={b.list_id === toBranch}>
                {b.list_name} {b.list_id === toBranch ? '(도착지로 선택됨)' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* To */}
        <div className="space-y-2">
          <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300">도착 지점 (입고)</label>
          <select
            value={toBranch}
            onChange={(e) => setToBranch(e.target.value)}
            className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
          >
            <option value="">도착 지점을 선택하세요</option>
            {branches.map(b => (
              <option key={b.list_id} value={b.list_id} disabled={b.list_id === fromBranch}>
                {b.list_name} {b.list_id === fromBranch ? '(출발지로 선택됨)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {fromBranch && (
        <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800 space-y-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
              <input 
                type="text" 
                placeholder="이동할 상품명 또는 바코드 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="w-full pl-12 pr-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
              />
            </div>
            <button 
              onClick={handleSearch}
              className="px-6 py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors"
            >
              검색
            </button>
          </div>

          {!selectedProduct ? (
            <div className="max-h-96 overflow-y-auto border border-neutral-100 dark:border-neutral-800 rounded-xl">
              {products.length === 0 ? (
                <div className="p-8 text-center text-neutral-500">
                  <Package className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <p>상품이 없거나 검색 결과가 없습니다.</p>
                </div>
              ) : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {products.map(p => (
                    <li 
                      key={p.item_id}
                      onClick={() => p.quantity > 0 && setSelectedProduct(p)}
                      className={`p-4 flex items-center justify-between transition-colors ${
                        p.quantity > 0 
                          ? 'hover:bg-blue-50 dark:hover:bg-blue-900/20 cursor-pointer' 
                          : 'opacity-50 cursor-not-allowed bg-neutral-50 dark:bg-neutral-900'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-neutral-900 dark:text-white">{p.item_name}</p>
                        <p className="text-sm text-neutral-500 font-mono mt-0.5">{p.sku_code}</p>
                      </div>
                      <div className="text-right">
                        <span className={`font-bold ${p.quantity > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-red-500'}`}>
                          {p.quantity}개
                        </span>
                        {p.quantity === 0 && <p className="text-xs text-red-500 mt-1">재고 없음</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="p-6 bg-blue-50 dark:bg-blue-900/10 rounded-xl border border-blue-100 dark:border-blue-900">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{selectedProduct.item_name}</h3>
                  <p className="text-sm text-neutral-500 font-mono">{selectedProduct.sku_code}</p>
                </div>
                <button 
                  onClick={() => setSelectedProduct(null)}
                  className="text-sm text-blue-600 hover:underline"
                >
                  다른 상품 선택
                </button>
              </div>

              <div className="flex flex-col md:flex-row gap-6 items-center">
                <div className="flex-1 w-full bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 text-center">
                  <p className="text-sm text-neutral-500 mb-1">출발지 현재 재고</p>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-white">{selectedProduct.quantity}개</p>
                </div>
                
                <ArrowRightLeft className="w-6 h-6 text-neutral-400 hidden md:block" />

                <div className="flex-1 w-full space-y-2">
                  <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300">이동할 수량</label>
                  <input 
                    type="number" 
                    min="1"
                    max={selectedProduct.quantity}
                    value={transferAmount || ''}
                    onChange={(e) => setTransferAmount(parseInt(e.target.value) || 0)}
                    className="w-full px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-center font-bold text-lg"
                  />
                  {transferAmount > selectedProduct.quantity && (
                    <p className="text-red-500 text-sm flex items-center gap-1 mt-1">
                      <AlertTriangle className="w-4 h-4" /> 이동 수량이 현재 재고보다 많습니다.
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-8 flex justify-end">
                <button
                  onClick={executeTransfer}
                  disabled={isSubmitting || transferAmount <= 0 || transferAmount > selectedProduct.quantity || !toBranch}
                  className="px-8 py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <FolderTree className="w-5 h-5" />
                  )}
                  {isSubmitting ? '처리 중...' : '재고 이동 실행'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Transfer History Log Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
          <h3 className="font-bold text-lg text-neutral-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-neutral-500" />
            재고 이동 내역
          </h3>
          <div className="flex items-center gap-3">
            <input 
              type="month" 
              value={logMonth}
              onChange={(e) => setLogMonth(e.target.value)}
              className="px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg text-sm"
            />
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              <input 
                type="text"
                placeholder="자재명 또는 바코드 검색"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="pl-9 pr-3 py-2 w-48 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                <th className="p-3 text-sm font-semibold text-neutral-500 cursor-pointer" onClick={() => {
                  setLogSortCol("created_at")
                  setLogSortDir(prev => logSortCol === "created_at" && prev === "desc" ? "asc" : "desc")
                }}>
                  일시 {logSortCol === "created_at" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
                </th>
                <th className="p-3 text-sm font-semibold text-neutral-500 cursor-pointer" onClick={() => {
                  setLogSortCol("product_name")
                  setLogSortDir(prev => logSortCol === "product_name" && prev === "asc" ? "desc" : "asc")
                }}>
                  자재명 {logSortCol === "product_name" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
                </th>
                <th className="p-3 text-sm font-semibold text-neutral-500">출발 지점</th>
                <th className="p-3 text-sm font-semibold text-neutral-500">도착 지점</th>
                <th className="p-3 text-sm font-semibold text-neutral-500 text-right cursor-pointer" onClick={() => {
                  setLogSortCol("amount")
                  setLogSortDir(prev => logSortCol === "amount" && prev === "asc" ? "desc" : "asc")
                }}>
                  이동 수량 {logSortCol === "amount" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
                </th>
                <th className="p-3 text-sm font-semibold text-neutral-500 text-center">담당자</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {logs
                .filter(log => logSearch === "" || log.product_name.includes(logSearch) || log.barcode.includes(logSearch))
                .sort((a, b) => {
                  if (logSortCol === "created_at") {
                    const timeA = a.created_at?.toMillis?.() || 0;
                    const timeB = b.created_at?.toMillis?.() || 0;
                    return logSortDir === "asc" ? timeA - timeB : timeB - timeA;
                  }
                  if (logSortCol === "product_name") {
                    return logSortDir === "asc" ? a.product_name.localeCompare(b.product_name) : b.product_name.localeCompare(a.product_name);
                  }
                  if (logSortCol === "amount") {
                    return logSortDir === "asc" ? a.amount - b.amount : b.amount - a.amount;
                  }
                  return 0;
                })
                .map(log => {
                  const fromName = branches.find(b => b.list_id === log.from_list_id)?.list_name || "삭제된 지점"
                  const toName = branches.find(b => b.list_id === log.to_list_id)?.list_name || "삭제된 지점"
                  return (
                    <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400">
                        {log.created_at?.toDate?.()?.toLocaleString() || "-"}
                      </td>
                      <td className="p-3 text-sm font-bold text-neutral-900 dark:text-neutral-100">
                        {log.product_name} <span className="font-mono text-xs text-neutral-500 font-normal ml-1">({log.barcode})</span>
                      </td>
                      <td className="p-3 text-sm text-neutral-600 dark:text-neutral-300">
                        <span className="bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 px-2 py-0.5 rounded text-xs">출발</span> {fromName}
                      </td>
                      <td className="p-3 text-sm text-neutral-600 dark:text-neutral-300">
                        <span className="bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 px-2 py-0.5 rounded text-xs">도착</span> {toName}
                      </td>
                      <td className="p-3 text-sm font-bold text-neutral-900 dark:text-neutral-100 text-right">
                        {log.amount}개
                      </td>
                      <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400 text-center">
                        {log.created_by_name || "알 수 없음"}
                      </td>
                    </tr>
                  )
                })}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-neutral-500">
                    해당 월에 재고 이동 내역이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
