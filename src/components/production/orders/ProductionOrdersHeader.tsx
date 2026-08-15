"use client"

import React from "react"
import { Plus, Download, Upload } from "lucide-react"

interface ProductionOrdersHeaderProps {
  onOpenOrderForm: () => void
  fileInputRef: React.RefObject<HTMLInputElement | null>
  handleProductionExcelUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  downloadOrdersExcel: () => void
  targetMonth: string
  setTargetMonth: (v: string) => void
  orderStatusFilter: string
  setOrderStatusFilter: (v: string) => void
  orderWarehouseFilter: string
  setOrderWarehouseFilter: (v: string) => void
  orderWarehouses: string[]
  getWarehouseName: (id: string) => string
  totalCount: number
}

export default function ProductionOrdersHeader({
  onOpenOrderForm,
  fileInputRef,
  handleProductionExcelUpload,
  downloadOrdersExcel,
  targetMonth,
  setTargetMonth,
  orderStatusFilter,
  setOrderStatusFilter,
  orderWarehouseFilter,
  setOrderWarehouseFilter,
  orderWarehouses,
  getWarehouseName,
  totalCount,
}: ProductionOrdersHeaderProps) {
  return (
    <>
      {/* 액션 컨트롤러 */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <button
          onClick={onOpenOrderForm}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" /> 생산지시 발령
        </button>
        <div className="flex gap-2">
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".xlsx, .xls"
            onChange={handleProductionExcelUpload}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> 엑셀 등록
          </button>
          <button
            onClick={downloadOrdersExcel}
            className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> 엑셀 출력
          </button>
        </div>
      </div>

      {/* 필터 컨트롤 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* 월별 조회 (Month Picker) */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">조회 월:</span>
            <input
              type="month"
              value={targetMonth}
              onChange={(e) => setTargetMonth(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">상태:</span>
            {[
              { v: "all", l: "전체" },
              { v: "PLANNED", l: "계획" },
              { v: "IN_PROGRESS", l: "생산중" },
              { v: "COMPLETED", l: "완료" },
            ].map(({ v, l }) => (
              <button
                key={v}
                onClick={() => setOrderStatusFilter(v)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  orderStatusFilter === v
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white dark:bg-neutral-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-neutral-700 hover:border-indigo-400"
                }`}
              >
                {l}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">생산라인:</span>
            <select
              value={orderWarehouseFilter}
              onChange={(e) => setOrderWarehouseFilter(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent"
            >
              <option value="all">전체 그룹별</option>
              {orderWarehouses.map((id) => (
                <option key={id} value={id}>
                  {getWarehouseName(id)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="text-xs text-gray-400 font-medium">검색결과 {totalCount}건</div>
      </div>
    </>
  )
}
