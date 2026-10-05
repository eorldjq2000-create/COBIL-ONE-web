"use client";

import React, { useState, useEffect } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Activity, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { collection, query, onSnapshot, orderBy, limit } from "firebase/firestore";
import { hasPermission } from "@/utils/permissions";
import { db } from "@/lib/firebase";

export default function MicroStopChart() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [data, setData] = useState<any[]>([]);

  useEffect(() => {
    if (!appUser?.company_code || !(hasPermission(appUser, 'canViewProduction') || hasPermission(appUser, 'canWriteProduction'))) return;
    const q = query(
      collection(db, "Companies", appUser.company_code, "MicroStops"),
      orderBy("created_at", "desc"),
      limit(12)
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const docs = snap.docs.map(d => {
        const dData = d.data();
        return {
          time: dData.time || new Date().toLocaleTimeString("ko-KR", { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }),
          loss_seconds: Number(dData.loss_seconds || 0),
        };
      }).reverse();
      setData(docs);
    }, (err) => {
      console.error("MicroStops sync error:", err);
      toast.error(t('데이터를 불러오지 못했습니다'));
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-[28px] p-6 shadow-sm space-y-4">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-2">
          <Activity className="w-5 h-5 text-indigo-500" />
          <h4 className="font-bold text-slate-800 dark:text-slate-100">{t('설비 초미세 정지(Micro-stops) 손실 분석')}</h4>
        </div>
        <span className="text-xs font-semibold px-2.5 py-1 bg-slate-50 dark:bg-slate-800 dark:text-slate-400 rounded-full border border-slate-100 dark:border-slate-800">
          {t('실시간 수집 (Edge Buffer)')}
        </span>
      </div>

      <div className="h-48 w-full flex items-center justify-center">
        {data.length > 0 ? (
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
        ) : (
          <div className="text-center space-y-1 p-4">
            <Activity className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{t('정지 기록이 없습니다 — 설비 화면에서 기록하세요')}</p>
          </div>
        )}
      </div>

      {data.length > 0 && (
        <div className="flex items-center space-x-2 text-xs text-rose-500 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-xl border border-rose-100 dark:border-rose-500/15">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{t('미세 정지 감지 로그가 집계되고 있습니다.')}</span>
        </div>
      )}
    </div>
  );
}
