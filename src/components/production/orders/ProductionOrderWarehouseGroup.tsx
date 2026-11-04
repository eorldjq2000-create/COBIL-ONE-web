"use client"

import React from "react"
import { ChevronRight, Play, CheckCircle, ArrowRightLeft, Layers } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface ProductionOrderWarehouseGroupProps {
  warehouseId: string
  groupOrders: any[]
  warehouses: any[]
  isExpanded: boolean
  onToggleExpand: () => void
  setShowOrderMoveModal: (v: any) => void
  handleStatusChange: (order: any, currentStatus: string) => void
}

const STATUS_MAP: Record<string, string> = {
  PLANNED: "계획(대기)",
  IN_PROGRESS: "생산 중",
  COMPLETED: "완료",
}

const STATUS_COLOR: Record<string, string> = {
  PLANNED: "bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-gray-400",
  IN_PROGRESS: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-bold",
  COMPLETED: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 font-bold",
}

export default function ProductionOrderWarehouseGroup({
  warehouseId,
  groupOrders,
  warehouses,
  isExpanded,
  onToggleExpand,
  setShowOrderMoveModal,
  handleStatusChange,
}: ProductionOrderWarehouseGroupProps) {
  const { t } = useLanguage()
  const getWarehouseName = (id: string) => warehouses.find((w) => w.id === id)?.name || id || t("미지정")
  const warehouseName = warehouseId === "__none__" ? t("미지정") : getWarehouseName(warehouseId)

  const inProgress = groupOrders.filter((o) => o.status === "IN_PROGRESS").length
  const planned = groupOrders.filter((o) => o.status === "PLANNED").length
  const completed = groupOrders.filter((o) => o.status === "COMPLETED").length

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div
        className="p-4 bg-gray-50/50 dark:bg-neutral-800/20 border-b border-gray-200 dark:border-neutral-800 flex items-center justify-between cursor-pointer"
        onClick={onToggleExpand}
      >
        <div className="flex items-center gap-2">
          <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
          <span className="font-bold text-gray-900 dark:text-white text-base">
            {t('{name} 생산라인').replace('{name}', warehouseName)}
          </span>
          <span className="text-xs text-gray-400 ml-1">
            {t('총 {count}건').replace('{count}', String(groupOrders.length))}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {planned > 0 && <span className="bg-gray-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-gray-600 font-medium">{t('대기 {count}').replace('{count}', String(planned))}</span>}
          {inProgress > 0 && <span className="bg-blue-100 dark:bg-blue-900/30 px-2 py-0.5 rounded text-blue-700 dark:text-blue-400 font-bold animate-pulse">{t('생산중 {count}').replace('{count}', String(inProgress))}</span>}
          {completed > 0 && <span className="bg-green-100 dark:bg-green-900/30 px-2 py-0.5 rounded text-green-700 dark:text-green-400 font-bold">{t('완료 {count}').replace('{count}', String(completed))}</span>}
        </div>
      </div>

      {isExpanded && (
        <div className="divide-y divide-gray-100 dark:divide-neutral-800">
          {groupOrders.map((o) => (
            <div
              key={o.id}
              className="p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-50/50 dark:hover:bg-neutral-800/10 transition-colors"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <strong className="text-gray-900 dark:text-white text-base">{o.product_name}</strong>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || ""}`}>
                    {STATUS_MAP[o.status] ? t(STATUS_MAP[o.status]) : o.status}
                  </span>
                  <span className="text-xs text-gray-400 font-mono">
                    {t('기안: {name}').replace('{name}', o.creator_name || t("관리자"))}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-xs text-gray-500 flex-wrap">
                  <span>
                    {t('계획수량: ')}<strong className="text-gray-800 dark:text-neutral-200">{t('{qty}개').replace('{qty}', String(o.planned_qty))}</strong>
                  </span>
                  <span>
                    {t('목표완료일: ')}<strong className="text-gray-850 dark:text-neutral-250">{o.planned_date}</strong>
                  </span>
                  {o.memo && <span className="text-neutral-400 italic">"{o.memo}"</span>}
                </div>

                {/* 자재 목록 펼치기 */}
                {o.required_materials && o.required_materials.length > 0 && (
                  <div className="mt-2 bg-gray-50 dark:bg-neutral-950 p-2.5 rounded-lg border border-gray-100 dark:border-neutral-850 max-w-lg">
                    <p className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1 mb-1.5">
                      <Layers className="w-3 h-3" /> {t('투입 소요 자재 목록')}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {o.required_materials.map((m: any, i: number) => (
                        <div
                          key={i}
                          className="text-xs flex justify-between items-center p-1 bg-white dark:bg-neutral-900 rounded border border-gray-100 dark:border-neutral-800"
                        >
                          <span className="text-gray-600 dark:text-gray-400">{m.name}</span>
                          <span className="font-bold text-gray-850 dark:text-white">
                            {m.required_qty} {m.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 상태 조작 컨트롤 */}
              <div className="flex gap-2 w-full md:w-auto shrink-0 justify-end">
                {o.status !== "COMPLETED" && (
                  <button
                    onClick={() => {
                      setShowOrderMoveModal({ id: o.id, current_warehouse: o.warehouse_id })
                    }}
                    className="px-3 py-2 border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-850 text-gray-600 dark:text-gray-300 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                    title={t('작업 창고 변경')}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" /> {t('라인 이동')}
                  </button>
                )}
                {o.status === "PLANNED" && (
                  <button
                    onClick={() => handleStatusChange(o, "PLANNED")}
                    className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 dark:hover:bg-indigo-900/30 rounded-lg text-xs font-bold flex items-center gap-1 transition-all"
                  >
                    <Play className="w-3.5 h-3.5" /> {t('생산 시작')}
                  </button>
                )}
                {o.status === "IN_PROGRESS" && (
                  <button
                    onClick={() => handleStatusChange(o, "IN_PROGRESS")}
                    className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-all shadow shadow-green-500/10"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> {t('생산 완료')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
