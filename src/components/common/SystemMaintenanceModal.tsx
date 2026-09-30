"use client"

import React from 'react'
import { ShieldAlert, Wrench, X } from 'lucide-react'
import ModalPortal from '@/components/common/ModalPortal';

interface SystemMaintenanceModalProps {
  isOpen: boolean
  onClose: () => void
  apiName?: string
  estimatedTime?: string
}

export default function SystemMaintenanceModal({
  isOpen,
  onClose,
  apiName = '해당 API 모듈',
  estimatedTime = '직후 상시 복구'
}: SystemMaintenanceModalProps) {
  if (!isOpen) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-6 max-w-md w-full shadow-2xl relative space-y-4">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <div className="p-3 bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-xl">
            <Wrench className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              시스템 긴급 점검 안내
            </h3>
            <p className="text-xs text-neutral-500 font-medium">System API Maintenance</p>
          </div>
        </div>

        <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40 p-4 rounded-xl text-xs space-y-2 text-neutral-700 dark:text-neutral-300">
          <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            [{apiName}] 서비스가 일시 점검 중입니다.
          </p>
          <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
            관리자 비상 방어 조치 및 서버 동기화 작업으로 인해 해당 API 호출이 제한됩니다. 작업 완료 즉시 자동으로 정상 재개됩니다.
          </p>
          <div className="pt-2 border-t border-amber-200/50 dark:border-amber-900/40 flex justify-between items-center font-semibold text-[11px]">
            <span>예상 완료 시각:</span>
            <span className="text-amber-700 dark:text-amber-400 font-bold">{estimatedTime}</span>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs rounded-xl transition shadow-xs"
          >
            확인
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
