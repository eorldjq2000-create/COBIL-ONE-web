"use client"

import React, { useState } from 'react'
import { Factory, Cpu, Wrench, AlertTriangle, CheckCircle2, Calendar, Gauge } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { calculateMpsSchedule, SalesOrderDemand, ProductionLineCapacity } from '@/lib/production/mpsEngine'
import { calculateMoldStatus, EquipmentMold } from '@/lib/production/equipmentEngine'
import { toast } from 'sonner'

export default function EnterpriseMpsPage() {
  const { t } = useLanguage()

  // 샘플 수주 및 라인 데이터
  const sampleDemands: SalesOrderDemand[] = [
    { order_id: 'SO-2026-001', item_code: 'MOT-A100', qty: 900, due_date: '2026-08-10' },
    { order_id: 'SO-2026-002', item_code: 'PCB-X200', qty: 450, due_date: '2026-08-12' },
  ]

  const sampleLines: ProductionLineCapacity[] = [
    { line_id: 'LINE-1', line_name: '제1 메인 조립라인', max_hours_per_day: 16, hourly_output_qty: 50 },
  ]

  const scheduledPlans = calculateMpsSchedule(sampleDemands, sampleLines)

  // 샘플 금형 모듈
  const sampleMold: EquipmentMold = {
    mold_id: 'MOLD-LINE1-01',
    mold_name: '자동차 범퍼 프레스 금형 #1',
    line_id: 'LINE-1',
    accumulated_stamping_count: 435000,
    max_stamping_limit: 500000,
    status: 'MAINTENANCE_REQUIRED',
    wear_percent: 87,
  }

  const moldCalc = calculateMoldStatus(sampleMold.accumulated_stamping_count, 0, sampleMold.max_stamping_limit)

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Factory className="w-5 h-5 text-indigo-500" />
            {t('Phase 7 MES 주생산계획(MPS) & 금형 수명 관리 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">수주 납기일 vs 공장 캐파 자동 분배 & 예방 보전</p>
        </div>
        <button
          onClick={() => toast.success('MPS 주생산계획이 확정 완료되었습니다.')}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-4 h-4" /> MPS 주생산계획 확정
        </button>
      </div>

      {/* 1. 라인 캐파 vs MPS 주생산계획 목록 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-purple-500" /> 일별 MPS 확정 생산 일정 (라인 캐파 분배)
        </h3>
        <div className="space-y-2">
          {scheduledPlans.map((plan) => (
            <div key={plan.plan_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{plan.item_code}</span>
                  <span className="text-neutral-400 font-mono">({plan.plan_id})</span>
                  {plan.is_capacity_over && (
                    <span className="px-2 py-0.5 bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400 font-bold rounded text-[10px]">
                      캐파 초과 (CAPACITY_OVER)
                    </span>
                  )}
                </div>
                <p className="text-neutral-500">납기일: {plan.scheduled_date} | 소요시간: {plan.required_hours}시간</p>
              </div>
              <span className="font-bold font-mono text-sm text-indigo-600 dark:text-indigo-400">
                {plan.scheduled_qty.toLocaleString()} EA
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 금형 누적 타발수 & 예방 보전 알림 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-amber-500" /> 금형 누적 타발수 & 예방 보전 (Stamping Counter)
          </h3>
          <span className={`px-2.5 py-1 rounded font-bold text-[11px] ${
            moldCalc.status === 'MAINTENANCE_REQUIRED' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-emerald-100 text-emerald-800'
          }`}>
            {moldCalc.status === 'MAINTENANCE_REQUIRED' ? '정비 필요 (85% 달성)' : '정상'}
          </span>
        </div>

        <div className="p-4 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/40 rounded-xl space-y-2">
          <div className="flex justify-between items-center font-bold">
            <span>{sampleMold.mold_name} ({sampleMold.mold_id})</span>
            <span className="font-mono text-amber-700 dark:text-amber-400">
              {sampleMold.accumulated_stamping_count.toLocaleString()} / {sampleMold.max_stamping_limit.toLocaleString()} 타발 ({moldCalc.wearPercent}%)
            </span>
          </div>

          <div className="w-full h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div style={{ width: `${moldCalc.wearPercent}%` }} className="bg-amber-500 h-full transition-all" />
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            * 타발수 85% 달성 시 정비 알림, 100% 달성 시 금형 교체 수명 도달
          </p>
        </div>
      </div>
    </div>
  )
}
