'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, TrendingUp, BarChart3, Users, MessageSquare, AlertTriangle, CheckSquare, Target } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

interface EmployeeEval {
  id: string;
  name: string;
  department: string;
  level: string;
  proposedGrade: 'S' | 'A' | 'B' | 'C' | null;
  history3Years: { year: number; grade: string; raisePct: number }[];
}

const INITIAL_EMPLOYEES: EmployeeEval[] = [
  { 
    id: 'EMP-001', name: '김코빌', department: '생산기술팀', level: '책임 (7년차)', proposedGrade: null,
    history3Years: [{year: 2023, grade: 'B', raisePct: 4.5}, {year: 2024, grade: 'A', raisePct: 6.2}, {year: 2025, grade: 'A', raisePct: 6.0}]
  },
  { 
    id: 'EMP-002', name: '이프론', department: 'IT기획팀', level: '선임 (4년차)', proposedGrade: null,
    history3Years: [{year: 2023, grade: 'B', raisePct: 5.0}, {year: 2024, grade: 'B', raisePct: 5.2}, {year: 2025, grade: 'S', raisePct: 8.5}]
  },
];

export default function EvaluationPage() {
    const { t } = useLanguage();
  const [employees, setEmployees] = useState<EmployeeEval[]>(INITIAL_EMPLOYEES);
  const [selectedEmp, setSelectedEmp] = useState<EmployeeEval | null>(null);
  const [show4AModal, setShow4AModal] = useState(false);

  // 등급 캘리브레이션 (강제 배분)
  const assignGrade = (empId: string, grade: 'S' | 'A' | 'B' | 'C') => {
    setEmployees(prev => prev.map(emp => emp.id === empId ? { ...emp, proposedGrade: grade } : emp));
  };

  const getAvgRaise = (emp: EmployeeEval) => {
    const sum = emp.history3Years.reduce((acc, curr) => acc + curr.raisePct, 0);
    return (sum / emp.history3Years.length).toFixed(1);
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/hr" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('평가 & 캘리브레이션 엔진')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('3개년 누적 대시보드, 구조화 평가표 및 4A 피드백 루프')}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* 좌측: 팀원 리스트 및 캘리브레이션 보드 */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 shadow-sm">
              <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
                <Users className="w-5 h-5 text-indigo-500" /> {t('팀원 캘리브레이션')}</h3>
              
              <div className="space-y-3">
                {employees.map(emp => (
                  <div 
                    key={emp.id} 
                    onClick={() => setSelectedEmp(emp)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${selectedEmp?.id === emp.id ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-900/20' : 'border-gray-200 dark:border-neutral-800 hover:border-indigo-300'}`}
                  >
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-bold text-gray-900 dark:text-white">{emp.name}</span>
                      <span className="text-xs text-gray-500">{emp.level}</span>
                    </div>
                    
                    <div className="flex gap-1 mt-3">
                      {['S', 'A', 'B', 'C'].map((g) => (
                        <button 
                          key={g}
                          onClick={(e) => { e.stopPropagation(); assignGrade(emp.id, g as any); }}
                          className={`flex-1 py-1 text-xs font-bold rounded border ${emp.proposedGrade === g ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-neutral-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-neutral-700 hover:bg-gray-50'}`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700">
                <h4 className="text-xs font-bold text-gray-500 mb-2">{t('현재 등급 분포 (상대평가 룰)')}</h4>
                <div className="flex h-4 rounded-full overflow-hidden mb-1">
                  <div className="bg-blue-500" style={{width: '20%'}}></div>
                  <div className="bg-emerald-500" style={{width: '30%'}}></div>
                  <div className="bg-amber-500" style={{width: '40%'}}></div>
                  <div className="bg-rose-500" style={{width: '10%'}}></div>
                </div>
                <div className="flex justify-between text-[10px] text-gray-500 font-bold">
                  <span>S (10%)</span><span>A (30%)</span><span>B (50%)</span><span>C (10%)</span>
                </div>
              </div>
            </div>
          </div>

          {/* 우측: 상세 데이터 및 구조화 평가표 */}
          <div className="lg:col-span-2 space-y-6">
            {selectedEmp ? (
              <>
                {/* 1. 3개년 누적 대시보드 (보상 기대치 갭 방어) */}
                <div className="bg-gradient-to-br from-indigo-50 to-blue-50 dark:from-indigo-900/20 dark:to-blue-900/10 rounded-2xl p-6 border border-indigo-100 dark:border-indigo-900/30">
                  <h3 className="font-bold text-indigo-900 dark:text-indigo-100 flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2"><TrendingUp className="w-5 h-5 text-indigo-600" /> {t('3개년 누적 보상/평가 히스토리')}</div>
                    <span className="text-sm bg-white dark:bg-neutral-800 px-3 py-1 rounded-full text-indigo-700 dark:text-indigo-300 shadow-sm font-mono">{selectedEmp.name}</span>
                  </h3>
                  
                  <div className="grid grid-cols-3 gap-4 mb-4">
                    {selectedEmp.history3Years.map((h, i) => (
                      <div key={i} className="bg-white/60 dark:bg-neutral-900/40 p-4 rounded-xl border border-white/40 dark:border-neutral-800">
                        <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">{h.year}{t('년')}</div>
                        <div className="flex items-end justify-between">
                          <span className="text-xl font-black text-gray-900 dark:text-white">{h.grade}{t('등급')}</span>
                          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">+{h.raisePct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm flex items-start gap-4">
                    <AlertTriangle className="w-6 h-6 text-amber-500 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-1">{t('매니저 인사이트 (보상 갭 알림)')}</h4>
                      <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                        {t('해당 직원의 최근 3년 평균 인상률은')}<strong>{getAvgRaise(selectedEmp)}%</strong>{t('입니다. 통계적 평균 희망 인상률(9.2%)과 약')}<strong>{(9.2 - parseFloat(getAvgRaise(selectedEmp))).toFixed(1)}{t('%의 갭(Gap)')}</strong>{t('이 존재합니다. 금년도에 \'B\' 이하 등급 배정 시 핵심 인재 이탈 가능성이 높은 \'위험 구간(Red Zone)\'에 속합니다.')}</p>
                    </div>
                  </div>
                </div>

                {/* 2. 구조화된 행동/역량 평가표 */}
                <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 border border-gray-200 dark:border-neutral-800 shadow-sm">
                  <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
                    <Target className="w-5 h-5 text-emerald-500" /> {t('구조화된 행동/역량 평가표')}</h3>
                  <p className="text-xs text-gray-500 mb-6">{t('주관적인 인상 평가를 방지하기 위해, 등급 산정의 근거를 아래 구체적인 \'행동 지표\'로 체크하여 시스템에 상시 투명하게 보존합니다.')}</p>

                  <div className="space-y-4">
                    <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-lg border border-gray-100 dark:border-neutral-700/50">
                      <CheckSquare className="w-5 h-5 text-emerald-500 mt-0.5" />
                      <div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{t('복잡한 문제 상황에서 데이터를 기반으로 대안을 2개 이상 제시하는가?')}</div>
                        <div className="text-xs text-gray-500 mt-1">{t('평가 근거: 1분기 재고 불일치 사태 시 엑셀 매크로 대안 제시 (A등급 요건 충족)')}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-lg border border-gray-100 dark:border-neutral-700/50">
                      <div className="w-5 h-5 rounded border-2 border-gray-300 dark:border-gray-600 mt-0.5"></div>
                      <div>
                        <div className="text-sm font-bold text-gray-900 dark:text-white">{t('타 부서와의 이견 발생 시 감정적 충돌 없이 합의점을 주도적으로 도출하는가?')}</div>
                        <div className="text-xs text-rose-500 mt-1">{t('미충족: 3분기 QC팀과의 스펙 이견 시 수동적 대처 기록됨')}</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex justify-end border-t border-gray-100 dark:border-neutral-800 pt-4">
                    <button onClick={() => setShow4AModal(true)} className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-all">
                      <MessageSquare className="w-5 h-5" /> {t('4A 피드백 면담(면담 템플릿) 시작')}</button>
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-gray-400 bg-gray-50 dark:bg-neutral-800/20 rounded-2xl border border-dashed border-gray-200 dark:border-neutral-800">
                <BarChart3 className="w-12 h-12 mb-2 text-gray-300" />
                <p>{t('좌측에서 팀원을 선택하여 캘리브레이션과 누적 데이터를 확인하세요.')}</p>
              </div>
            )}
          </div>
        </div>

        {/* 3. 4A 피드백 루프 면담 가이드 모달 */}
        {show4AModal && selectedEmp && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-2xl w-full shadow-2xl relative">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
                <MessageSquare className="w-6 h-6 text-indigo-500" /> {t('4A 면담 템플릿 (골든타임 대응)')}</h2>
              <p className="text-sm text-gray-500 mb-6">
                {t('평가 직후 30일 골든타임 이직 예방 루프입니다.')}{selectedEmp.name}{t('님에게 등급(')}{selectedEmp.proposedGrade || '미정'}{t(')을 설명할 때 아래 4가지 원칙(4A)을 반드시 준수하여 스크립트를 작성하고 공유하십시오.')}</p>
              
              <div className="space-y-4">
                <div className="p-4 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800/50 rounded-xl">
                  <h4 className="font-bold text-blue-900 dark:text-blue-400 mb-1">{t('1. Acknowledgment (인정)')}</h4>
                  <p className="text-xs text-blue-700 dark:text-blue-300 mb-2">{t('올해 직원이 가장 크게 기여한 사실 기반의 팩트를 먼저 구체적으로 인정하십시오.')}</p>
                  <textarea className="w-full bg-white dark:bg-neutral-950 border border-blue-200 dark:border-blue-800 rounded-lg p-2 text-sm" rows={2} placeholder={t('예: 1분기 공정 불량률을 15% 단축시킨 점을 회사는 매우 높게 평가합니다.')}></textarea>
                </div>

                <div className="p-4 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/50 rounded-xl">
                  <h4 className="font-bold text-emerald-900 dark:text-emerald-400 mb-1">{t('2. Answer (투명한 답변)')}</h4>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 mb-2">{t('왜 이 등급이 나왔는지 \'구조화 평가표\'를 근거로 투명하게 답변하십시오.')}</p>
                  <textarea className="w-full bg-white dark:bg-neutral-950 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2 text-sm" rows={2} placeholder={t('예: 다만, 3분기 QC팀과의 소통 지연 이슈가 구조화 지표에서 미충족으로 작용하여 B등급이 배정되었습니다.')}></textarea>
                </div>

                <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 rounded-xl">
                  <h4 className="font-bold text-amber-900 dark:text-amber-400 mb-1">{t('3. Action (행동 계획) & 4. Apology (제도적 한계 사과)')}</h4>
                  <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">{t('내년 S등급을 위한 행동 계획을 제안하고, 상대평가 룰의 한계(모두 S를 줄 수 없음)에 대해 진솔하게 양해를 구하십시오.')}</p>
                  <textarea className="w-full bg-white dark:bg-neutral-950 border border-amber-200 dark:border-amber-800 rounded-lg p-2 text-sm" rows={2}></textarea>
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
                <button onClick={() => setShow4AModal(false)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                <button onClick={() => { alert('면담 스크립트가 대상 직원에게 투명하게 공유되었습니다.'); setShow4AModal(false); }} className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-colors">{t('면담 기록 시스템 보존')}</button>
              </div>
            </div>
          </div>
        )}

      </div>
    </SubscriptionGuard>
  );
}
