"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function LiveClockHeader() {
  const { t } = useLanguage();
  const [now, setNow] = useState("");

  useEffect(() => {
    setNow(new Date().toLocaleTimeString(undefined, { timeZone: 'Asia/Seoul' }));
    const interval = setInterval(() => {
      setNow(new Date().toLocaleTimeString(undefined, { timeZone: 'Asia/Seoul' }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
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
  );
}
