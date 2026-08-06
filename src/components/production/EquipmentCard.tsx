"use client";

import React from 'react'
import { Activity, Settings, AlertOctagon, Wrench } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface EquipmentCardProps {
  equipment: any;
  onSimulateShot: (id: string, count: number) => void;
  onCreateWorkOrder?: (equipment: any) => void;
}

export default function EquipmentCard({ equipment, onSimulateShot, onCreateWorkOrder }: EquipmentCardProps) {
    const { t, formatCurrency } = useLanguage();
  const currentShots = equipment.current_shots || 0
  const maxShots = equipment.max_shots || 100000
  const ratio = (currentShots / maxShots) * 100
  
  const isWarning = ratio >= 90
  const isDanger = ratio >= 100

  return (
    <div className={`p-5 rounded-xl border-2 transition-all shadow-sm ${
      isDanger ? 'bg-rose-50 border-rose-500 dark:bg-rose-950/20' : 
      isWarning ? 'bg-amber-50 border-amber-500 dark:bg-amber-950/20' : 
      'bg-white border-gray-200 dark:bg-neutral-900 dark:border-neutral-800'
    }`}>
      
      <div className="flex justify-between items-start mb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${isDanger ? 'bg-rose-100 text-rose-600' : isWarning ? 'bg-amber-100 text-amber-600' : 'bg-indigo-100 text-indigo-600'}`}>
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white text-lg">{equipment.name}</h3>
            <span className="text-xs font-semibold text-gray-500 dark:text-neutral-400">{t('설비 ID:')}{equipment.id}</span>
          </div>
        </div>
        
        {isDanger ? (
          <span className="flex items-center gap-1 text-xs px-2 py-1 bg-rose-600 text-white rounded-full font-bold shadow-sm animate-pulse">
            <AlertOctagon className="w-3.5 h-3.5" /> {t('한계 도달 (정지 권장)')}</span>
        ) : isWarning ? (
          <span className="flex items-center gap-1 text-xs px-2 py-1 bg-amber-500 text-white rounded-full font-bold shadow-sm">
            <Wrench className="w-3.5 h-3.5" /> {t('예방 정비 요망')}</span>
        ) : (
          <span className="flex items-center gap-1 text-xs px-2 py-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 rounded-full font-bold">
            <Activity className="w-3.5 h-3.5" /> {t('가동 중')}</span>
        )}
      </div>

      <div className="mb-4">
        <div className="flex justify-between text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
          <span>{t('금형 타발수 (Shots)')}</span>
          <span>{currentShots.toLocaleString()} / {maxShots.toLocaleString()}</span>
        </div>
        <div className="w-full bg-gray-200 dark:bg-neutral-800 rounded-full h-2.5 overflow-hidden">
          <div 
            className={`h-2.5 rounded-full ${isDanger ? 'bg-rose-600' : isWarning ? 'bg-amber-500' : 'bg-indigo-500'}`}
            style={{ width: `${Math.min(ratio, 100)}%` }}
          ></div>
        </div>
        <p className="text-[10px] text-right mt-1 text-gray-400">
          {t('* 2중 에지 로깅 큐 적용됨 (오프라인 무결성 보장)')}</p>
      </div>

      <div className="pt-4 border-t border-gray-100 dark:border-neutral-800/50 flex flex-col sm:flex-row gap-2">
        <button 
          onClick={() => onSimulateShot(equipment.id, 150)}
          className="flex-1 py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-700 dark:text-gray-200 text-xs font-semibold rounded-lg transition-colors"
        >
          {t('+150회 입력')}
        </button>
        {isWarning && onCreateWorkOrder && (
          <button
            onClick={() => onCreateWorkOrder(equipment)}
            className="flex-1 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm flex items-center justify-center gap-1"
          >
            <Wrench className="w-3.5 h-3.5" />
            {t('정비 지시서 발행')}
          </button>
        )}
      </div>
    </div>
  )
}
