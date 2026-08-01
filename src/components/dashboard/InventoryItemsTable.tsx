"use client"
import { useParams } from "next/navigation"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { Search, Package, ArrowUp, ArrowDown } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface InventoryItemsTableProps {
  allItemsSearch: string
  setAllItemsSearch: (val: string) => void
  paginatedItems: any[]
  lists: { list_id: string; list_name: string }[]
  handleSort: (col: any) => void
  sortColumn: string
  sortDirection: "asc" | "desc"
  totalPages: number
  currentPage: number
  setCurrentPage: (updater: number | ((p: number) => number)) => void
  totalCount: number
  itemsPerPage: number
}

export default function InventoryItemsTable({
  allItemsSearch,
  setAllItemsSearch,
  paginatedItems,
  lists,
  handleSort,
  sortColumn,
  sortDirection,
  totalPages,
  currentPage,
  setCurrentPage,
  totalCount,
  itemsPerPage
}: InventoryItemsTableProps) {
  const { t } = useLanguage()
  const router = useLocalizedRouter()
  const params = useParams()
  const lang = params?.lang as string || 'ko'

  const SortIcon = ({ col }: { col: string }) => {
    if (sortColumn !== col) return <span className="ml-1 text-neutral-300 dark:text-neutral-600"><ArrowUp className="w-3 h-3 inline-block" /></span>
    return sortDirection === "asc"
      ? <ArrowUp className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
  }

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-full">
            <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('tbl.realtimeTitle') || "전체 자재 실시간 목록"}</h2>
            <p className="text-xs text-neutral-500">{t('tbl.totalTypes') || "전체"} {totalCount}{t('wh.unitTypes') || "종 자재"}</p>
          </div>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder={t('tbl.searchPlaceholder') || "자재명, 바코드 검색..."}
            value={allItemsSearch}
            onChange={e => setAllItemsSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-800 dark:text-white"
          />
        </div>
      </div>

      <div className="hidden md:block overflow-x-auto h-[600px] overflow-y-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 z-10 border-b border-neutral-200 dark:border-neutral-800 font-bold text-neutral-500">
            <tr>
              <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("item_name")}>{t('tbl.itemName') || "자재명"} <SortIcon col="item_name" /></th>
              <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("sku_code")}>{t('tbl.skuCode') || "바코드(SKU)"} <SortIcon col="sku_code" /></th>
              <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("status")}>{t('tbl.status') || "상태"} <SortIcon col="status" /></th>
              <th className="py-3 px-4 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("quantity")}>{t('tbl.quantity') || "수량"} <SortIcon col="quantity" /></th>
              <th className="py-3 px-4 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("safety_stock")}>{t('tbl.safetyStock') || "안전재고"} <SortIcon col="safety_stock" /></th>
              <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("list_name")}>{t('tbl.warehouse') || "창고"} <SortIcon col="list_name" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
            {paginatedItems.map(item => {
              const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-"
              const today = new Date(); today.setHours(0,0,0,0)
              const isExpired = item.expiration_date && new Date(item.expiration_date) < today
              const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
              const rawStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
              
              const displayStatus = rawStatus === "만료됨" ? (t('wh.statusExpired') || "만료됨") :
                                    rawStatus === "임박" ? (t('wh.statusExpiring') || "임박") :
                                    rawStatus === "부족" ? (t('wh.statusLow') || "부족") :
                                    (t('wh.statusNormal') || "정상");

              const statusColor =
                rawStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                rawStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
                rawStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
                rawStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
                "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400"
              return (
                <tr 
                  key={`${item.list_id}_${item.item_id}`} 
                  onClick={() => item.list_id && router.push(`/warehouse/lists/${item.list_id}?item=${item.item_id}`)}
                  className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 font-semibold text-neutral-900 dark:text-neutral-100">{item.item_name}</td>
                  <td className="py-3 px-4 text-neutral-500 text-xs font-mono">{item.sku_code || "-"}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusColor}`}>{displayStatus}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-neutral-900 dark:text-neutral-100">{item.quantity} <span className="text-xs font-normal text-neutral-400">{item.unit}</span></td>
                  <td className="py-3 px-4 text-right text-neutral-500">{item.safety_stock}</td>
                  <td className="py-3 px-4 text-xs text-neutral-500 dark:text-neutral-400 font-semibold">{listName}</td>
                </tr>
              )
            })}
            {paginatedItems.length === 0 && (
              <tr><td colSpan={6} className="py-10 text-center text-neutral-400">{t('tbl.noItems') || "자재가 없습니다."}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Card View */}
      <div className="block md:hidden p-4 space-y-3 max-h-[500px] overflow-y-auto bg-neutral-50/50 dark:bg-neutral-950/50">
        {paginatedItems.length === 0 ? (
          <div className="py-10 text-center text-neutral-400">{t('자재가 없습니다.')}</div>
        ) : (
          paginatedItems.map(item => {
            const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-"
            const today = new Date(); today.setHours(0,0,0,0)
            const isExpired = item.expiration_date && new Date(item.expiration_date) < today
            const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
            const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
            const statusColor =
              displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
              displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
              displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
              displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
              "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400"
            
            return (
              <div 
                key={`mobile-${item.list_id}_${item.item_id}`} 
                onClick={() => item.list_id && router.push(`/warehouse/lists/${item.list_id}?item=${item.item_id}`)}
                className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3 cursor-pointer hover:border-blue-400 transition-colors"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-neutral-900 dark:text-white text-base truncate">{item.item_name}</h3>
                    <div className="text-xs text-neutral-500 font-mono mt-0.5 truncate">{item.sku_code || "바코드 없음"}</div>
                  </div>
                  <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${statusColor}`}>
                    {displayStatus}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('안전재고')}</span>
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300">{item.safety_stock} {item.unit}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-bold text-neutral-400 mb-0.5">{t('창고')}</span>
                    <span className="font-semibold text-neutral-700 dark:text-neutral-300 truncate">{listName}</span>
                  </div>
                </div>

                <div className="flex items-baseline justify-end gap-1 mt-1">
                  <span className="text-2xl font-black text-neutral-900 dark:text-white">{item.quantity}</span>
                  <span className="text-sm font-bold text-neutral-500">{item.unit}</span>
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="border-t border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">
            {t('총')}{totalCount}{t('개 중')}{(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, totalCount)}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50"
            >
              {t('이전')}</button>
            <span className="text-xs font-bold text-neutral-900 dark:text-white px-2">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50"
            >
              {t('다음')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
