"use client";

import React from 'react'
import { FileWarning, Zap, RefreshCw, Send } from 'lucide-react'
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";

interface MrpTableProps {
  summaries: any[]
  loading: boolean
  onGeneratePR: (orderId: string, materials: any[]) => void
  onTriggerFaaS: (orderId: string) => void
}

export default function MrpTable({ summaries, loading, onGeneratePR, onTriggerFaaS }: MrpTableProps) {
    const { t, formatCurrency } = useLanguage();
  if (loading) {
    return <div className="p-8 text-center text-gray-500 animate-pulse">{t('MRP 데이터를 불러오는 중입니다...')}</div>
  }

  if (summaries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 bg-gray-50 dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300 dark:border-neutral-700">
        <FileWarning className="w-12 h-12 text-gray-400 mb-3" />
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('활성화된 MRP 연산 결과가 없습니다')}</h3>
        <p className="text-sm text-gray-500 mt-1 text-center">
          {t('수주서가 확정(APPROVED)되면 백그라운드 FaaS를 통해')}<br/>{t('자동으로 자재 소요량이 연산되어 이곳에 표시됩니다.')}</p>
      </div>
    )
  }

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage } = usePagination(summaries, 20);

  return (
    <div className="space-y-6">
      {paginatedData.map((summary) => {
        const shortages = summary.materials?.filter((m: any) => m.shortage > 0) || []
        const hasShortage = shortages.length > 0

        return (
          <div key={summary.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow-md transition-shadow">
            <div className="bg-gray-50 dark:bg-neutral-950 px-5 py-4 border-b border-gray-200 dark:border-neutral-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Zap className="w-4 h-4 text-indigo-500" />
                  {t('수주번호:')}{summary.order_id}
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                  {t('연산 일시:')}{summary.calculated_at?.toDate ? summary.calculated_at.toDate().toLocaleString() : '최근'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => onTriggerFaaS(summary.order_id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-700 dark:text-gray-200 text-xs font-semibold rounded-md transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('재연산(FaaS)')}</button>
                {hasShortage && !summary.is_pr_created && (
                  <button
                    onClick={() => onGeneratePR(summary.order_id, summary.materials)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-md shadow-sm transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {t('부족 자재 발주 기안(PR) 작성')}</button>
                )}
                {summary.is_pr_created && (
                  <span className="px-3 py-1.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs font-semibold rounded-md">
                    {t('기안 작성 완료')}</span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-gray-50/50 dark:bg-neutral-900/50 text-gray-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">{t('자재/품목코드')}</th>
                    <th className="px-5 py-3 font-medium">{t('품목명')}</th>
                    <th className="px-5 py-3 font-medium text-right">{t('총 소요량')}</th>
                    <th className="px-5 py-3 font-medium text-right">{t('현재 재고')}</th>
                    <th className="px-5 py-3 font-medium text-right">{t('부족 수량')}</th>
                    <th className="px-5 py-3 font-medium">{t('권장 공급사')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {summary.materials?.map((mat: any, idx: number) => (
                    <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors">
                      <td className="px-5 py-3 font-medium text-gray-900 dark:text-white">{mat.sku_code}</td>
                      <td className="px-5 py-3 text-gray-700 dark:text-neutral-300">{mat.item_name}</td>
                      <td className="px-5 py-3 text-right font-medium">{mat.required_qty.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right text-indigo-600 dark:text-indigo-400 font-medium">{mat.current_stock.toLocaleString()}</td>
                      <td className="px-5 py-3 text-right">
                        {mat.shortage > 0 ? (
                          <span className="text-rose-600 font-bold">-{mat.shortage.toLocaleString()}</span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-gray-500 text-xs">{mat.preferred_supplier}</td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
            </div>
          )
        })}
        
        {summaries.length > 0 && (
          <div className="mt-4">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalCount={totalCount}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>
    )
  }
