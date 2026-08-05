"use client"

import React from 'react'
import { Users, Award, Clock, CheckCircle2, Briefcase, ChevronRight } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { calculateMboGrades, MboEvaluationScore } from '@/lib/hr/mboEngine'
import { calculateWbsLaborCost, WbsManHourTask } from '@/lib/hr/wbsEngine'
import { toast } from 'sonner'

export default function EnterpriseHrMboPage() {
  const { t } = useLanguage()

  // 샘플 MBO 다면 고과
  const sampleMbo: MboEvaluationScore[] = [
    { emp_id: 'EMP-101', emp_name: '김철수 팀장', self_score: 85, manager_score: 92, executive_score: 95 },
    { emp_id: 'EMP-102', emp_name: '이영희 수석', self_score: 80, manager_score: 82, executive_score: 84 },
  ]

  const mboResults = calculateMboGrades(sampleMbo)

  // 샘플 WBS 공수
  const sampleWbs: WbsManHourTask[] = [
    { task_id: 'WBS-001', task_name: '스마트 MES 프론트엔드 구축', project_code: 'PRJ-2026', assigned_emp_id: 'EMP-101', logged_hours: 120, hourly_rate: 45000 },
    { task_id: 'WBS-002', task_name: 'WORM 감사 서버 통제 모듈 개발', project_code: 'PRJ-2026', assigned_emp_id: 'EMP-102', logged_hours: 80, hourly_rate: 42000 },
  ]

  const wbsResults = calculateWbsLaborCost(sampleWbs)

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-500" />
            {t('Phase 8 HR MBO 다면평가 & WBS 실공수(Man-Hour) 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">3단계 다면 고과 (자가30%+부서장40%+임원30%) & 프로젝트 노무비 연동</p>
        </div>
        <button
          onClick={() => toast.success('2026 하반기 MBO 고과 평가 및 WBS 공수가 최종 승인되었습니다.')}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5"
        >
          <Award className="w-4 h-4" /> MBO 고과 최종 확정
        </button>
      </div>

      {/* 1. MBO 3단계 다면 고과 평가 결과 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <Award className="w-4 h-4 text-purple-500" /> MBO 다면 고과 평가 & 상대평가 캘리브레이션
        </h3>
        <div className="space-y-2">
          {mboResults.map((res) => (
            <div key={res.emp_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{res.emp_name}</span>
                  <span className="text-neutral-400 font-mono">({res.emp_id})</span>
                  <span className={`px-2 py-0.5 font-bold rounded text-[10px] ${
                    res.grade === 'S' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                    res.grade === 'A' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-neutral-200 text-neutral-700'
                  }`}>
                    {res.grade} 등급
                  </span>
                </div>
                <p className="text-neutral-500">가중 총점: {res.weighted_total_score}점 (자가30% + 부서장40% + 임원30%)</p>
              </div>
              <span className="font-bold font-mono text-sm text-indigo-600 dark:text-indigo-400">
                {res.weighted_total_score} 점
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 프로젝트 WBS 실공수(Man-Hour) & 노무비 연산 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
          <Clock className="w-4 h-4" /> 프로젝트 WBS 태스크 단위 실공수(Man-Hour) & 노무비 대사
        </h3>
        <div className="space-y-2">
          {wbsResults.map((item) => (
            <div key={item.task_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
              <div>
                <span className="font-bold text-neutral-900 dark:text-neutral-100">{item.task_name}</span>
                <p className="text-neutral-500 font-mono text-[11px]">{item.task_id} | 투입공수: {item.logged_hours}시간</p>
              </div>
              <span className="font-bold font-mono text-sm text-emerald-600 dark:text-emerald-400">
                {item.total_labor_cost.toLocaleString()} 원
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
