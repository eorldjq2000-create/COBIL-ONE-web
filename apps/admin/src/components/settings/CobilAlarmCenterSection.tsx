"use client"

import React from 'react'
import { AlertTriangle } from 'lucide-react'

interface CobilAlarmCenterSectionProps {
  appUser: any
  enableAbnormalQty: boolean
  setEnableAbnormalQty: (v: boolean) => void
  abnormalQtyThreshold: number
  setAbnormalQtyThreshold: (v: number) => void
  isSavingAlarms: boolean
  handleSaveAlarmSettings: () => void
}

export default function CobilAlarmCenterSection({
  appUser,
  enableAbnormalQty,
  setEnableAbnormalQty,
  abnormalQtyThreshold,
  setAbnormalQtyThreshold,
  isSavingAlarms,
  handleSaveAlarmSettings
}: CobilAlarmCenterSectionProps) {
  if (appUser?.role !== "master") return null

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <AlertTriangle className="w-5 h-5 text-purple-500" />
        알람 센터 설정
      </h2>
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex flex-col gap-1">
          <label htmlFor="enable-abnormal-qty" className="flex items-center gap-3 cursor-pointer">
            <input 
              id="enable-abnormal-qty"
              type="checkbox" 
              checked={enableAbnormalQty}
              onChange={(e) => setEnableAbnormalQty(e.target.checked)}
              className="w-5 h-5 rounded border-neutral-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
            />
            <span className="font-bold text-neutral-900 dark:text-neutral-100">이상 수량 발생 알람 활성화</span>
          </label>
          <p className="text-sm text-neutral-500 pl-8">작업자가 특정 수량 이상을 한 번에 입/출고할 경우 관리자에게 알람을 보냅니다.</p>
        </div>

        {enableAbnormalQty && (
          <div className="pl-8 flex items-center gap-3">
            <label htmlFor="abnormal-qty-threshold" className="text-sm font-bold text-neutral-700 dark:text-neutral-300">기준 수량:</label>
            <div className="relative">
              <input 
                id="abnormal-qty-threshold"
                type="number" 
                value={abnormalQtyThreshold}
                onChange={(e) => setAbnormalQtyThreshold(Number(e.target.value))}
                className="w-24 px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white text-right pr-6 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
              />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-500 text-xs font-bold">개</span>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button 
            onClick={handleSaveAlarmSettings}
            disabled={isSavingAlarms}
            className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2 text-sm"
          >
            {isSavingAlarms ? "저장 중..." : "설정 저장"}
          </button>
        </div>
      </div>
    </section>
  )
}
