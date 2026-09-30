"use client"

import React from "react"
import { ArrowRightLeft, X } from "lucide-react"
import ModalPortal from '@/components/common/ModalPortal';

interface ProductionOrderMoveModalProps {
  showOrderMoveModal: { id: string; current_warehouse: string } | null
  setShowOrderMoveModal: (v: any) => void
  handleOrderMove: (orderId: string, warehouseId: string) => void
  warehouses: any[]
}

export default function ProductionOrderMoveModal({
  showOrderMoveModal,
  setShowOrderMoveModal,
  handleOrderMove,
  warehouses,
}: ProductionOrderMoveModalProps) {
  if (!showOrderMoveModal) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
          <h2 className="font-bold text-base flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-indigo-500" /> 생산지시 소속라인 이동
          </h2>
          <button
            onClick={() => setShowOrderMoveModal(null)}
            className="p-1 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-xs text-gray-500">이 생산 공정이 가동될 작업 창고(생산라인)를 변경하십시오.</p>
          <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border rounded-xl">
            {warehouses.map((w) => (
              <label
                key={w.id}
                className={`flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-850 rounded cursor-pointer ${
                  showOrderMoveModal.current_warehouse === w.id
                    ? "bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold"
                    : ""
                }`}
              >
                <input
                  type="radio"
                  className="w-4 h-4 text-indigo-600 rounded-full"
                  name="order-move-target"
                  checked={showOrderMoveModal.current_warehouse === w.id}
                  onChange={() =>
                    setShowOrderMoveModal({ id: showOrderMoveModal.id, current_warehouse: w.id })
                  }
                />
                <span className="text-xs">{w.name}</span>
              </label>
            ))}
          </div>
          <div className="flex gap-2 pt-2">
            <button
              onClick={() => setShowOrderMoveModal(null)}
              className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              취소
            </button>
            <button
              onClick={() => handleOrderMove(showOrderMoveModal.id, showOrderMoveModal.current_warehouse)}
              className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md"
            >
              작업지 옮기기
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
