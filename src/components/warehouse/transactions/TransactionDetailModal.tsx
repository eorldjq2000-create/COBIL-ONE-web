"use client"

import { ClipboardList, X, ArrowDownToLine, ArrowUpFromLine, Building } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import ModalPortal from "@/components/common/ModalPortal"
import { Transaction } from "@/hooks/useWarehouseTransactions"

interface TransactionDetailModalProps {
  selectedDetailTx: Transaction | null
  onClose: () => void
  formatDate: (ts: string | number | { seconds?: number; toDate?: () => Date } | null | undefined) => string
  getWarehouseName: (tx: Transaction) => string
  onNavigateWarehouse?: (listId: string, itemId: string) => void
}

export function TransactionDetailModal({
  selectedDetailTx,
  onClose,
  formatDate,
  getWarehouseName,
  onNavigateWarehouse,
}: TransactionDetailModalProps) {
  const { t } = useLanguage()

  if (!selectedDetailTx) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/50 dark:bg-neutral-950/50">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="font-bold text-lg text-neutral-900 dark:text-white">
              {t('입출고 세부 상세 내역')}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 text-sm">
          {/* Type and Item Name Header */}
          <div className="flex items-start justify-between pb-4 border-b border-neutral-100 dark:border-neutral-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                {selectedDetailTx.type === "IN" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-xs font-bold border border-green-200 dark:border-green-800">
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    {t('입고')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400 text-xs font-bold border border-red-200 dark:border-red-800">
                    <ArrowUpFromLine className="w-3.5 h-3.5" />
                    {t('출고')}
                  </span>
                )}
                <span className="text-xs text-neutral-400">{formatDate(selectedDetailTx.created_at)}</span>
              </div>
              <h2 className="text-xl font-bold text-neutral-900 dark:text-white">{selectedDetailTx.item_name}</h2>
              <p className="text-xs text-neutral-500 font-mono mt-0.5">{selectedDetailTx.sku_code || "바코드 없음"}</p>
            </div>
            <div className="text-right">
              <span className="text-xs text-neutral-400 block mb-1">{t('입출고 수량')}</span>
              <span className={`text-2xl font-black ${selectedDetailTx.type === 'IN' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                {selectedDetailTx.type === 'IN' ? '+' : '-'}{selectedDetailTx.quantity}
              </span>
            </div>
          </div>

          {/* Grid Details */}
          <div className="grid grid-cols-2 gap-4 bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800">
            <div>
              <span className="text-xs font-bold text-neutral-400 block mb-1">{t('소속 창고')}</span>
              {selectedDetailTx.list_id && onNavigateWarehouse ? (
                <button
                  type="button"
                  onClick={() => {
                    const targetListId = selectedDetailTx.list_id;
                    if (!targetListId) return;
                    const targetItemId = selectedDetailTx.item_id;
                    onClose();
                    onNavigateWarehouse(targetListId, targetItemId);
                  }}
                  className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <Building className="w-3.5 h-3.5" />
                  {getWarehouseName(selectedDetailTx)}
                </button>
              ) : (
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">{getWarehouseName(selectedDetailTx)}</span>
              )}
            </div>

            <div>
              <span className="text-xs font-bold text-neutral-400 block mb-1">{selectedDetailTx.type === 'IN' ? t('입고처 (출처)') : t('출고처 (현장명)')}</span>
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedDetailTx.target || "-"}</span>
            </div>

            <div>
              <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 담당자')}</span>
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedDetailTx.user_name || "-"}</span>
            </div>

            <div>
              <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 일시 (KST)')}</span>
              <span className="font-semibold text-neutral-800 dark:text-neutral-200">{formatDate(selectedDetailTx.created_at)}</span>
            </div>
          </div>

          {/* Memo */}
          <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/60 dark:border-neutral-800">
            <span className="text-xs font-bold text-neutral-400 block mb-1">{t('작업 메모')}</span>
            <p className="text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">{selectedDetailTx.memo || t('등록된 메모가 없습니다.')}</p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-neutral-50/50 dark:bg-neutral-950/50 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl text-sm font-bold hover:bg-neutral-800 dark:hover:bg-white transition-colors"
          >
            {t('확인')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
