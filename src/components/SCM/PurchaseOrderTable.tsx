import React, { useState } from "react"
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders"
import { Eye, X, FileText, Check } from "lucide-react"

interface PurchaseOrderTableProps {
  orders: PurchaseOrder[]
  searchTerm: string
  onGetItems: (poId: string) => Promise<POItem[]>
  onApprove: (po: PurchaseOrder) => Promise<boolean>
}

export default function PurchaseOrderTable({ orders, searchTerm, onGetItems, onApprove }: PurchaseOrderTableProps) {
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null)
  const [items, setItems] = useState<POItem[]>([])
  const [loading, setLoading] = useState(false)
  const [approving, setApproving] = useState<Record<string, boolean>>({})

  const handleViewDetails = async (po: PurchaseOrder) => {
    setSelectedPO(po)
    setLoading(true)
    setItems([])
    const poItems = await onGetItems(po.id)
    setItems(poItems)
    setLoading(false)
  }

  const handleApproveClick = async (po: PurchaseOrder) => {
    setApproving(prev => ({ ...prev, [po.id]: true }))
    await onApprove(po)
    setApproving(prev => ({ ...prev, [po.id]: false }))
  }

  const filteredOrders = orders.filter(
    po => po.po_number.toLowerCase().includes(searchTerm.toLowerCase()) || 
          po.supplier_name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-4 pl-6">발주 번호</th>
              <th className="p-4">공급처명</th>
              <th className="p-4 text-right">총액</th>
              <th className="p-4">납기기한 요구일</th>
              <th className="p-4 text-center">결재 및 진행 상태</th>
              <th className="p-4 pr-6 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {filteredOrders.map(po => (
              <tr key={po.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20 transition-colors">
                <td className="p-4 pl-6 font-mono font-bold text-neutral-900 dark:text-white">{po.po_number}</td>
                <td className="p-4">{po.supplier_name}</td>
                <td className="p-4 text-right font-black text-blue-600 dark:text-blue-400 font-mono">
                  {po.total_amount.toLocaleString()}원
                </td>
                <td className="p-4 font-medium text-neutral-600 dark:text-neutral-400">{po.request_date}</td>
                <td className="p-4 text-center">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                    po.status === 'COMPLETED' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' :
                    po.status === 'PENDING_INBOUND' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400' :
                    po.status === 'PENDING_APPROVAL' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400' :
                    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}>
                    {po.status === 'COMPLETED' ? '입고 완료' : 
                     po.status === 'PENDING_INBOUND' ? '납기/입고 대기' : 
                     po.status === 'PENDING_APPROVAL' ? '결재 대기' : '취소됨'}
                  </span>
                </td>
                <td className="p-4 pr-6 text-right flex justify-end gap-2">
                  <button onClick={() => handleViewDetails(po)} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs">
                    <Eye className="w-4 h-4" /> 보기
                  </button>
                  {po.status === 'PENDING_APPROVAL' && (
                    <button onClick={() => handleApproveClick(po)} disabled={approving[po.id]} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition-all">
                      <Check className="w-3.5 h-3.5" /> {approving[po.id] ? "승인 중" : "승인"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedPO && (
        <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden animate-in zoom-in-95 duration-200">
            <button onClick={() => setSelectedPO(null)} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" /></button>

            <div className="flex items-center space-x-3 mb-6">
              <FileText className="w-6 h-6 text-blue-600" />
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">발주 기안 명세 상세</h3>
                <span className="text-xs text-neutral-400 font-mono">{selectedPO.po_number}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">공급처</span>
                <span className="font-bold text-neutral-900 dark:text-white">{selectedPO.supplier_name}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">요구 기한</span>
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">{selectedPO.request_date}</span>
              </div>
            </div>

            <div className="mb-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">발주 상세 명세</h4>
              {loading ? (
                <div className="text-center py-4 text-xs text-neutral-500">자재 내역 조회 중...</div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/20 rounded-xl text-sm border border-neutral-100/50 dark:border-neutral-800">
                      <div>
                        <div className="font-bold text-neutral-800 dark:text-neutral-200">{item.item_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">SKU: {item.sku_code}</div>
                        <div className="text-xs text-neutral-400">수량: {item.qty}개</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-neutral-900 dark:text-white font-mono">{(item.qty * item.unit_price).toLocaleString()}원</div>
                        <div className="text-[10px] text-neutral-400 font-mono">단가: {item.unit_price.toLocaleString()}원</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedPO.memo && (
              <div className="p-3 bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 rounded-2xl text-xs text-neutral-500 dark:text-neutral-400 mb-6">
                <strong>비고:</strong> {selectedPO.memo}
              </div>
            )}

            <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
              <div>
                <span className="text-xs text-neutral-400 block">총 구매액</span>
                <span className="font-bold text-xl text-blue-600 dark:text-blue-400 font-mono">{selectedPO.total_amount.toLocaleString()}원</span>
              </div>
              <button onClick={() => setSelectedPO(null)} className="py-3 px-6 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold transition-colors text-sm">닫기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
