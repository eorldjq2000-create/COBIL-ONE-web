"use client"

import React from 'react'
import { Clock, Search, ArrowUp, ArrowDown } from "lucide-react"
import { TransferLog, Branch } from "@/hooks/useBranchTransfer"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";

interface TransferHistoryTableProps {
  logs: TransferLog[]
  logMonth: string
  setLogMonth: (v: string) => void
  logSearch: string
  setLogSearch: (v: string) => void
  logSortCol: "created_at" | "product_name" | "amount"
  setLogSortCol: (v: "created_at" | "product_name" | "amount") => void
  logSortDir: "asc" | "desc"
  setLogSortDir: (updater: "asc" | "desc" | ((prev: "asc" | "desc") => "asc" | "desc")) => void
  branches: Branch[]
}

export default function TransferHistoryTable({
  logs,
  logMonth,
  setLogMonth,
  logSearch,
  setLogSearch,
  logSortCol,
  setLogSortCol,
  logSortDir,
  setLogSortDir,
  branches
}: TransferHistoryTableProps) {
    const { t, formatCurrency } = useLanguage();
  const processedLogs = React.useMemo(() => {
    return logs
      .filter(log => logSearch === "" || log.product_name.includes(logSearch) || log.barcode.includes(logSearch))
      .sort((a, b) => {
        if (logSortCol === "created_at") {
          const timeA = a.created_at?.toMillis?.() || 0
          const timeB = b.created_at?.toMillis?.() || 0
          return logSortDir === "asc" ? timeA - timeB : timeB - timeA
        }
        if (logSortCol === "product_name") {
          return logSortDir === "asc" ? a.product_name.localeCompare(b.product_name) : b.product_name.localeCompare(a.product_name)
        }
        if (logSortCol === "amount") {
          return logSortDir === "asc" ? a.amount - b.amount : b.amount - a.amount
        }
        return 0
      })
  }, [logs, logSearch, logSortCol, logSortDir])

  const { 
    paginatedData, 
    currentPage, 
    totalPages, 
    totalCount, 
    itemsPerPage, 
    setCurrentPage,
    resetPage
  } = usePagination(processedLogs, 20)

  React.useEffect(() => {
    resetPage()
  }, [logSearch, logMonth, logSortCol, logSortDir])

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
        <h3 className="font-bold text-lg text-neutral-900 dark:text-white flex items-center gap-2">
          <Clock className="w-5 h-5 text-neutral-500" />
          {t('재고 이동 내역')}</h3>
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
              placeholder={t('자재명 또는 바코드 검색')}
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
                {t('일시')}{logSortCol === "created_at" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
              </th>
              <th className="p-3 text-sm font-semibold text-neutral-500 cursor-pointer" onClick={() => {
                setLogSortCol("product_name")
                setLogSortDir(prev => logSortCol === "product_name" && prev === "asc" ? "desc" : "asc")
              }}>
                {t('자재명')}{logSortCol === "product_name" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
              </th>
              <th className="p-3 text-sm font-semibold text-neutral-500">{t('출발 지점')}</th>
              <th className="p-3 text-sm font-semibold text-neutral-500">{t('도착 지점')}</th>
              <th className="p-3 text-sm font-semibold text-neutral-500 text-right cursor-pointer" onClick={() => {
                setLogSortCol("amount")
                setLogSortDir(prev => logSortCol === "amount" && prev === "asc" ? "desc" : "asc")
              }}>
                {t('이동 수량')}{logSortCol === "amount" && (logSortDir === "asc" ? <ArrowUp className="w-3 h-3 inline" /> : <ArrowDown className="w-3 h-3 inline" />)}
              </th>
              <th className="p-3 text-sm font-semibold text-neutral-500 text-center">{t('담당자')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {paginatedData.map(log => {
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
                      <span className="bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 px-2 py-0.5 rounded text-xs">{t('출발')}</span> {fromName}
                    </td>
                    <td className="p-3 text-sm text-neutral-600 dark:text-neutral-300">
                      <span className="bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 px-2 py-0.5 rounded text-xs">{t('도착')}</span> {toName}
                    </td>
                    <td className="p-3 text-sm font-bold text-neutral-900 dark:text-neutral-100 text-right">
                      {log.amount}{t('개')}</td>
                    <td className="p-3 text-sm text-neutral-600 dark:text-neutral-400 text-center">
                      {log.created_by_name || "알 수 없음"}
                    </td>
                  </tr>
                )
              })}
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-neutral-500">
                  {t('해당 월에 재고 이동 내역이 없습니다.')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        itemsPerPage={itemsPerPage}
        onPageChange={setCurrentPage}
      />
    </div>
  )
}
