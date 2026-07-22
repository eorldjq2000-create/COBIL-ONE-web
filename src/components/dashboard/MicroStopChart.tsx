 "use client";

import React, { useState, useEffect } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { AlertCircle, Activity } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function MicroStopChart() {
    const { t } = useLanguage();
  const [data, setData] = useState<any[]>([]);

  // 1분 배치 요약 집계 데이터 시뮬레이팅 피드
  useEffect(() => {
    const mockData = Array.from({ length: 12 }, (_, i) => {
      const min = i * 5;
      return {
        time: `14:${min < 10 ? "0" + min : min}`,
        micro_stops: Math.floor(Math.random() * 8) + 1,
        loss_seconds: Math.floor(Math.random() * 25) + 5,
        availability: parseFloat((95 + Math.random() * 4).toFixed(1))
      };
    });
    setData(mockData);
  }, []);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[28px] p-6 shadow-sm space-y-4">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-2">
          <Activity className="w-5 h-5 text-indigo-500" />
          <h4 className="font-bold text-slate-800 dark:text-slate-100">{t('설비 초미세 정지(Micro-stops) 손실 분석')}</h4>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 bg-slate-50 dark:bg-slate-800 dark:text-slate-400 rounded-full border border-slate-100 dark:border-slate-800">
          {t('1분 배치 집계 (Edge Buffer)')}</span>
      </div>

      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorLoss" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2}/>
                <stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
            <XAxis dataKey="time" stroke="#94a3b8" fontSize={10} tickLine={false} />
            <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
            <Tooltip 
              contentStyle={{ background: "#0f172a", border: "none", borderRadius: "12px", color: "#fff" }}
              labelStyle={{ color: "#94a3b8", fontSize: "11px", fontWeight: "bold" }}
            />
            <Area type="monotone" dataKey="loss_seconds" name={t('손실 시간(초)')} stroke="#f43f5e" strokeWidth={2} fillOpacity={1} fill="url(#colorLoss)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="flex items-center space-x-2 text-xs text-rose-500 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-xl border border-rose-100 dark:border-rose-500/15">
        <AlertCircle className="w-4 h-4 flex-shrink-0" />
        <span>{t('미세 정지 누적 손실로 인해 오늘 평균 설비 가동율이 약 1.4% 감소했습니다.')}</span>
      </div>
    </div>
  );
}
