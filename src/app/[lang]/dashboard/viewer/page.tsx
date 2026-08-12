 "use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { Play, ShieldAlert, Cpu, Layers } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

const MicroStopChart = dynamic(() => import("@/components/dashboard/MicroStopChart"), {
  ssr: false,
  loading: () => <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[28px] p-6 h-64 animate-pulse" />
});

export default function ZeroLoginViewerPage() {
    const { t } = useLanguage();
  const [now, setNow] = useState("");

  useEffect(() => {
    setNow(new Date().toLocaleTimeString());
    const interval = setInterval(() => {
      setNow(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-white p-8 flex flex-col justify-between font-sans">
      {/* 대화면 헤더 */}
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="w-4 h-4 bg-emerald-500 rounded-full animate-pulse" />
          <h1 className="text-3xl font-black tracking-wider text-slate-100">COBIL-ONE LIVE MONITOR</h1>
        </div>
        <div className="text-right">
          <span className="text-slate-400 font-semibold block text-xs">{t('실시간 시스템 관제 시각')}</span>
          <span className="text-2xl font-mono font-bold text-indigo-400">{now}</span>
        </div>
      </div>

      {/* 가동 및 성능 3대 KPI 대시보드 그리드 */}
      <div className="grid grid-cols-3 gap-6 my-8">
        <div className="bg-slate-900/60 border border-slate-800 p-6 rounded-[24px] flex items-center space-x-4">
          <div className="p-3 bg-indigo-500/10 rounded-2xl">
            <Cpu className="w-8 h-8 text-indigo-400" />
          </div>
          <div>
            <span className="text-slate-400 text-xs font-semibold block">{t('종합 설비 효율 (OEE)')}</span>
            <span className="text-3xl font-black font-mono text-emerald-400">97.8%</span>
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 p-6 rounded-[24px] flex items-center space-x-4">
          <div className="p-3 bg-rose-500/10 rounded-2xl">
            <ShieldAlert className="w-8 h-8 text-rose-400" />
          </div>
          <div>
            <span className="text-slate-400 text-xs font-semibold block">{t('금일 라인 경고 발생')}</span>
            <span className="text-3xl font-black font-mono text-rose-400">{t('2건')}</span>
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 p-6 rounded-[24px] flex items-center space-x-4">
          <div className="p-3 bg-indigo-500/10 rounded-2xl">
            <Layers className="w-8 h-8 text-indigo-400" />
          </div>
          <div>
            <span className="text-slate-400 text-xs font-semibold block">{t('1시간당 생산 생산량')}</span>
            <span className="text-3xl font-black font-mono text-indigo-400">1,240 U/H</span>
          </div>
        </div>
      </div>

      {/* 초미세 비집계 손실 차트 배치 */}
      <div className="grid grid-cols-3 gap-6 flex-1 items-stretch">
        <div className="col-span-2">
          <MicroStopChart />
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-[28px] p-6 flex flex-col justify-between">
          <div>
            <h4 className="font-bold mb-4 text-slate-200">{t('주요 공정 모니터링')}</h4>
            <div className="space-y-3.5">
              <div className="flex justify-between items-center bg-slate-950 p-3.5 rounded-xl border border-slate-800/80">
                <span className="text-xs">{t('1호기 사출 프레스')}</span>
                <span className="text-xs font-bold text-emerald-400 flex items-center space-x-1">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RUNNING</span>
                </span>
              </div>
              <div className="flex justify-between items-center bg-slate-950 p-3.5 rounded-xl border border-slate-800/80">
                <span className="text-xs">{t('2호기 AI 비전 검사기')}</span>
                <span className="text-xs font-bold text-amber-400">STANDBY</span>
              </div>
              <div className="flex justify-between items-center bg-slate-950 p-3.5 rounded-xl border border-slate-800/80">
                <span className="text-xs">{t('3호기 포장 팔레타이저')}</span>
                <span className="text-xs font-bold text-emerald-400 flex items-center space-x-1">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RUNNING</span>
                </span>
              </div>
            </div>
          </div>

          <div className="text-center py-4 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-400">
            {t('현 관제 뷰는 로그인 세션 없이 실시간 조회만 가능하도록 제한 설계되었습니다.')}</div>
        </div>
      </div>
    </div>
  );
}
