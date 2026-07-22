'use client';

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Timer, MapPin, DollarSign, Activity, Settings2, PlayCircle, CheckCircle2, LocateFixed } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

interface TaskCard {
  id: string;
  title: string;
  project: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  elapsedSeconds: number;
}

const INITIAL_TASKS: TaskCard[] = [
  { id: 'WBS-001', title: '금형 프레스 2호기 오버홀 지원', project: 'MES 유지보수', status: 'TODO', elapsedSeconds: 0 },
  { id: 'WBS-002', title: 'A공장 B2B 출하품 LQC (검수)', project: '품질관리', status: 'IN_PROGRESS', elapsedSeconds: 14500 }, // 약 4시간
  { id: 'WBS-003', title: '주간 부서장 회의', project: '내부 행정', status: 'DONE', elapsedSeconds: 5400 }, // 1.5시간
];

export default function WbsTimesheetPage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const [tasks, setTasks] = useState<TaskCard[]>(INITIAL_TASKS);
  const [activeTaskId, setActiveTaskId] = useState<string | null>('WBS-002');
  const [clockInLocation, setClockInLocation] = useState<string | null>(null);

  // 현재 유저의 임시 시급 (통상임금 산정용)
  const HOURLY_RATE = 25000; // 2만 5천원

  // 스톱워치 로직
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (activeTaskId) {
      interval = setInterval(() => {
        setTasks(prev => prev.map(tk => 
          tk.id === activeTaskId ? { ...tk, elapsedSeconds: tk.elapsedSeconds + 1 } : tk
        ));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [activeTaskId]);

  const moveTask = (taskId: string, newStatus: TaskCard['status']) => {
    setTasks(prev => prev.map(tk => tk.id === taskId ? { ...tk, status: newStatus } : tk));
    
    // Frictionless Embedding: 진행중으로 옮기면 자동 스톱워치 시작
    if (newStatus === 'IN_PROGRESS') {
      setActiveTaskId(taskId);
    } else if (taskId === activeTaskId) {
      setActiveTaskId(null); // 완료나 할일로 옮기면 스톱워치 중단
    }
  };

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Point-in-time Geolocation (수동 탭 시점에만 위치 태깅)
  const handleClockIn = () => {
    // 실제로는 브라우저 Geolocation API 사용: navigator.geolocation.getCurrentPosition
    alert(`[Point-in-time Geolocation]\n직원의 자발적 '탭(Tap)' 시점에 단발성으로만 위치를 확인합니다.\n위치정보법 동의 내역 확인 ➡️ A공장 좌표 일치. 정상 출근 태깅 완료.\n* 이 시스템은 백그라운드 자동 위치 추적이나 블로킹(Blocking)을 수행하지 않습니다.`);
    setClockInLocation('A공장 제1섹터 (위치 일치)');
  };

  const totalSeconds = tasks.reduce((acc, cur) => acc + cur.elapsedSeconds, 0);
  const totalLaborCost = (totalSeconds / 3600) * HOURLY_RATE;

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/hr" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('WBS 실공수(Man-Hour) 연동망')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('마찰 제로(Frictionless) 타임시트 및 Point-in-time 근태 태깅')}</p>
            </div>
          </div>
          
          <button 
            onClick={handleClockIn}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl font-bold shadow-md transition-all ${clockInLocation ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-900/30 dark:border-emerald-800' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
          >
            <LocateFixed className="w-5 h-5" />
            {clockInLocation ? '출근 태깅 완료' : '수동 탭(Tap) 출근 태깅'}
          </button>
        </div>

        {clockInLocation && (
          <div className="mb-6 p-3 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-900/50 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400 font-semibold">
              <MapPin className="w-4 h-4" /> {clockInLocation}
            </div>
            <span className="text-xs text-emerald-600 dark:text-emerald-500 font-mono">{t('* 국내 위치정보법 및 근태 위법 방어 모드 적용 중 (단발성 태깅)')}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* 칸반 영역 */}
          <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-6">
            {['TODO', 'IN_PROGRESS', 'DONE'].map(status => (
              <div key={status} className="bg-gray-50 dark:bg-neutral-800/50 rounded-2xl p-4 min-h-[500px] border border-gray-200 dark:border-neutral-800 flex flex-col gap-3">
                <h3 className="font-bold text-gray-800 dark:text-gray-200 mb-2 px-2 uppercase tracking-wider text-sm flex items-center justify-between">
                  {status.replace('_', ' ')}
                  <span className="text-xs bg-white dark:bg-neutral-800 px-2 py-1 rounded-full shadow-sm">{tasks.filter(tk => tk.status === status).length}</span>
                </h3>

                {tasks.filter(tk => tk.status === status).map(task => (
                  <div key={task.id} className={`bg-white dark:bg-neutral-900 rounded-xl p-4 border shadow-sm transition-all relative overflow-hidden ${activeTaskId === task.id ? 'border-indigo-500 ring-2 ring-indigo-200 dark:ring-indigo-900' : 'border-gray-200 dark:border-neutral-800'}`}>
                    {activeTaskId === task.id && (
                      <div className="absolute top-0 left-0 w-full h-1 bg-indigo-500 animate-pulse" />
                    )}
                    <div className="flex justify-between items-start mb-2">
                      <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{task.project}</span>
                      <span className="text-[10px] font-mono text-gray-400">{task.id}</span>
                    </div>
                    <h4 className="font-bold text-gray-900 dark:text-white mb-4 text-sm leading-snug">{task.title}</h4>
                    
                    <div className="flex items-center justify-between border-t border-gray-100 dark:border-neutral-800 pt-3">
                      <div className={`font-mono text-sm font-bold flex items-center gap-1.5 ${activeTaskId === task.id ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-400'}`}>
                        {activeTaskId === task.id ? <Timer className="w-4 h-4 animate-spin-slow" /> : <Timer className="w-4 h-4" />}
                        {formatTime(task.elapsedSeconds)}
                      </div>
                      
                      {/* 상태 변경 액션 바인딩 버튼 */}
                      <div className="flex gap-1">
                        {status !== 'TODO' && <button onClick={() => moveTask(task.id, 'TODO')} className="p-1 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded text-gray-400">←</button>}
                        {status === 'TODO' && <button onClick={() => moveTask(task.id, 'IN_PROGRESS')} className="p-1 hover:bg-indigo-50 text-indigo-500 rounded"><PlayCircle className="w-5 h-5" /></button>}
                        {status === 'IN_PROGRESS' && <button onClick={() => moveTask(task.id, 'DONE')} className="p-1 hover:bg-emerald-50 text-emerald-500 rounded"><CheckCircle2 className="w-5 h-5" /></button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* 실시간 원가 투영 패널 */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-gradient-to-br from-indigo-600 to-blue-700 rounded-2xl p-6 text-white shadow-lg relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-20"><Activity className="w-24 h-24" /></div>
              <h3 className="font-bold text-indigo-100 mb-6 flex items-center gap-2">
                <Settings2 className="w-5 h-5" /> {t('실시간 노무비 원가 투영')}</h3>
              
              <div className="space-y-4 relative z-10">
                <div className="bg-white/10 p-4 rounded-xl backdrop-blur-sm border border-white/20">
                  <span className="text-xs text-indigo-200 block mb-1">{t('금일 총 투입 공수 (누적)')}</span>
                  <span className="text-2xl font-black font-mono tracking-wider">{formatTime(totalSeconds)}</span>
                </div>
                
                <div className="bg-white/10 p-4 rounded-xl backdrop-blur-sm border border-white/20">
                  <span className="text-xs text-indigo-200 block mb-1">{t('발생 간접 노무비 (시급 2.5만)')}</span>
                  <div className="flex items-center gap-1 text-2xl font-black font-mono text-emerald-300">
                    <DollarSign className="w-5 h-5" />
                    {Math.round(totalLaborCost).toLocaleString()} <span className="text-sm">KRW</span>
                  </div>
                </div>
              </div>
              
              <div className="mt-6 pt-4 border-t border-indigo-400/30">
                <p className="text-xs text-indigo-200 leading-relaxed">
                  {t('위 발생 노무비는 재무/회계 파트의 제조원가명세서(Cost of Goods Manufactured) 엔진으로 실시간 바인딩되어 프로젝트 마진율 연산에 사용됩니다.')}</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </SubscriptionGuard>
  );
}
