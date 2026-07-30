'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Activity, Wrench, AlertOctagon, CheckCircle2, Play, Settings } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

// 가상 금형(Mold) 데이터베이스
interface MoldEquipment {
  id: string;
  name: string;
  maxLife: number; // 보증 타발수
  currentShots: number; // 현재 타발수
  status: 'RUNNING' | 'MAINTENANCE' | 'IDLE';
  lastMaintainedAt: string;
}

const INITIAL_MOLDS: MoldEquipment[] = [
  { id: 'MOLD-A01', name: '상판 프레스 금형 1호기', maxLife: 100000, currentShots: 45000, status: 'RUNNING', lastMaintainedAt: '2026-01-15' },
  { id: 'MOLD-B02', name: '하우징 사출 금형 (고정밀)', maxLife: 50000, currentShots: 48200, status: 'RUNNING', lastMaintainedAt: '2025-11-02' },
  { id: 'MOLD-C03', name: '측면 커버 벤딩 금형', maxLife: 80000, currentShots: 79500, status: 'RUNNING', lastMaintainedAt: '2025-08-20' },
  { id: 'MOLD-D04', name: '백패널 프레스 2호기', maxLife: 120000, currentShots: 11800, status: 'IDLE', lastMaintainedAt: '2026-06-10' },
];

export default function PredictiveMaintenancePage() {
    const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [molds, setMolds] = useState<MoldEquipment[]>(INITIAL_MOLDS);
  const [plcActive, setPlcActive] = useState(false);
  const [workOrders, setWorkOrders] = useState<string[]>([]);

  // 가상 PLC 시뮬레이션 (타발수 실시간 증가)
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (plcActive) {
      interval = setInterval(() => {
        setMolds(prev => prev.map(mold => {
          if (mold.status === 'RUNNING') {
            // PLC에서 무작위로 10~500샷씩 데이터가 들어온다고 가정
            const newShots = mold.currentShots + Math.floor(Math.random() * 200) + 50;
            return { ...mold, currentShots: newShots > mold.maxLife ? mold.maxLife : newShots };
          }
          return mold;
        }));
      }, 1500);
    }
    return () => clearInterval(interval);
  }, [plcActive]);

  // 예지 보전 트리거 로직 (수명 90% 도달 감지)
  useEffect(() => {
    molds.forEach(mold => {
      const lifeRatio = mold.currentShots / mold.maxLife;
      if (lifeRatio >= 0.9 && mold.status !== 'MAINTENANCE') {
        const orderId = `WO-${mold.id}-${Date.now().toString().slice(-4)}`;
        // 이미 발급된 지시서가 없는 경우에만 발급 (중복 방지)
        if (!workOrders.some(wo => wo.includes(mold.id))) {
          setWorkOrders(prev => [`[${orderId}] ${mold.name} 수명 임계치(90%) 도달 ➡️ 예방 정비 요망`, ...prev]);
        }
      }
    });
  }, [molds, workOrders]);

  const requestMaintenance = (id: string) => {
    setMolds(prev => prev.map(m => m.id === id ? { ...m, status: 'MAINTENANCE' } : m));
  };

  const finishMaintenance = (id: string) => {
    setMolds(prev => prev.map(m => m.id === id ? { 
      ...m, 
      status: 'IDLE', 
      currentShots: 0, // 오버홀(Overhaul) 후 0으로 리셋 또는 차감
      lastMaintainedAt: new Date().toISOString().split('T')[0] 
    } : m));
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('예지 보전 대시보드 (PdM)')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('IoT PLC 연동 금형 타발수(Shot Count) 실시간 트래커 및 정비 자동화')}</p>
            </div>
          </div>
          
          <button
            onClick={() => setPlcActive(!plcActive)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold transition-all shadow-sm ${
              plcActive 
                ? 'bg-red-100 text-red-700 hover:bg-red-200 border border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800' 
                : 'bg-green-600 text-white hover:bg-green-700 shadow-md'
            }`}
          >
            {plcActive ? <Square className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
            {plcActive ? '가상 PLC 수집 중단' : '가상 PLC 데이터 수신 가동'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* 설비 리스트 메인 패널 */}
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {molds.map(mold => {
                const ratio = mold.currentShots / mold.maxLife;
                const percentage = Math.min(Math.round(ratio * 100), 100);
                
                let gaugeColor = 'bg-emerald-500';
                let textColor = 'text-emerald-700 dark:text-emerald-400';
                let statusBadge = <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">{t('정상 가동')}</span>;
                
                if (ratio >= 0.9) {
                  gaugeColor = 'bg-rose-500 animate-pulse';
                  textColor = 'text-rose-700 dark:text-rose-400';
                  statusBadge = <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300 flex items-center gap-1"><AlertOctagon className="w-3 h-3" />{t('위험 임계치')}</span>;
                } else if (ratio >= 0.7) {
                  gaugeColor = 'bg-amber-500';
                  textColor = 'text-amber-700 dark:text-amber-400';
                  statusBadge = <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">{t('주의 요망')}</span>;
                }

                if (mold.status === 'MAINTENANCE') {
                  gaugeColor = 'bg-neutral-400';
                  textColor = 'text-neutral-500';
                  statusBadge = <span className="px-2 py-0.5 rounded text-xs font-bold bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300 flex items-center gap-1"><Wrench className="w-3 h-3" />{t('정비 중')}</span>;
                } else if (mold.status === 'IDLE') {
                  gaugeColor = 'bg-blue-400';
                  statusBadge = <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300">{t('대기 중')}</span>;
                }

                return (
                  <div key={mold.id} className={`bg-white dark:bg-neutral-900 p-5 rounded-2xl border ${ratio >= 0.9 && mold.status !== 'MAINTENANCE' ? 'border-rose-300 dark:border-rose-800 shadow-rose-100 dark:shadow-rose-900/20 shadow-md' : 'border-gray-200 dark:border-neutral-800 shadow-sm'} transition-all`}>
                    <div className="flex items-start justify-between mb-4">
                      <div>
                        <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                          <Settings className="w-4 h-4 text-gray-400" />
                          {mold.name}
                        </h3>
                        <p className="text-xs font-mono text-gray-500 mt-1">{mold.id}</p>
                      </div>
                      {statusBadge}
                    </div>

                    <div className="mb-2 flex justify-between items-end">
                      <span className="text-sm font-semibold text-gray-600 dark:text-gray-400">{t('누적 타발수 (Shot Count)')}</span>
                      <span className={`text-2xl font-bold font-mono ${textColor}`}>
                        {mold.currentShots.toLocaleString()} <span className="text-sm font-normal text-gray-400">/ {mold.maxLife.toLocaleString()}</span>
                      </span>
                    </div>

                    {/* Gauge Bar */}
                    <div className="h-3 w-full bg-gray-100 dark:bg-neutral-800 rounded-full overflow-hidden mb-4">
                      <div 
                        className={`h-full ${gaugeColor} transition-all duration-500 ease-out`} 
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100 dark:border-neutral-800">
                      <div className="text-xs text-gray-500">{t('최근 정비:')}{mold.lastMaintainedAt}</div>
                      <div>
                        {mold.status === 'RUNNING' && ratio >= 0.9 && (
                          <button 
                            onClick={() => requestMaintenance(mold.id)}
                            className="px-3 py-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-900/30 dark:hover:bg-rose-900/50 rounded-lg text-xs font-bold transition-colors"
                          >
                            {t('정비로 전환')}</button>
                        )}
                        {mold.status === 'MAINTENANCE' && (
                          <button 
                            onClick={() => finishMaintenance(mold.id)}
                            className="px-3 py-1.5 bg-neutral-800 text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 rounded-lg text-xs font-bold transition-colors flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" /> {t('완료 처리')}</button>
                        )}
                        {mold.status === 'IDLE' && (
                          <button 
                            onClick={() => setMolds(prev => prev.map(m => m.id === mold.id ? { ...m, status: 'RUNNING' } : m))}
                            className="px-3 py-1.5 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:hover:bg-emerald-900/50 rounded-lg text-xs font-bold transition-colors"
                          >
                            {t('가동 재개')}</button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 작업지시서 자동 발급 패널 */}
          <div className="lg:col-span-1">
            <div className="bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-900/50 rounded-2xl p-6 h-full shadow-sm">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/40 rounded-lg">
                  <Activity className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                </div>
                <h3 className="font-bold text-lg text-indigo-900 dark:text-indigo-100">{t('자동 예방정비 지시서')}</h3>
              </div>
              <p className="text-sm text-indigo-700 dark:text-indigo-300 mb-6">
                {t('수명 임계치(90%)를 초과한 설비가 감지되면, 불량품(NG) 발생을 막기 위해')}<strong>{t('작업지시서(Work Order)가 자동으로 발행')}</strong>{t('됩니다.')}</p>

              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2 custom-scrollbar">
                {workOrders.length === 0 ? (
                  <div className="text-center py-12 text-indigo-300 dark:text-indigo-700">
                    <CheckCircle2 className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-semibold">{t('발급된 위험 정비 지시가 없습니다.')}</p>
                  </div>
                ) : (
                  workOrders.map((order, idx) => (
                    <div key={idx} className="bg-white dark:bg-neutral-800 p-4 rounded-xl shadow-sm border-l-4 border-rose-500 animate-in slide-in-from-right-4 fade-in duration-300">
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{new Date().toLocaleString()}</p>
                      <p className="text-sm font-bold text-gray-800 dark:text-gray-200 leading-relaxed">{order}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}

// 아이콘 헬퍼 (Play, Square 대체용으로 별도 import 하지 않았으므로 더미 컴포넌트 선언)
function Square(props: any) {
  return <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/></svg>;
}
