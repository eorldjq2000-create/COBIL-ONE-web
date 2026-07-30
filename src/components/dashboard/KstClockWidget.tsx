"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Clock } from 'lucide-react';

export default function KstClockWidget() {
  const { t } = useLanguage();
  const [kstTime, setKstTime] = useState<Date | null>(null);

  useEffect(() => {
    const updateTime = () => {
      // Get current time
      const now = new Date();
      
      // We want to force it to KST. Wait, usually a client renders its own local time. 
      // But requirement says KST.
      // Get UTC time, then add 9 hours.
      const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
      const kst = new Date(utc + (3600000 * 9));
      
      setKstTime(kst);
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  if (!kstTime) return null;

  const hours = kstTime.getHours().toString().padStart(2, '0');
  const minutes = kstTime.getMinutes().toString().padStart(2, '0');
  const seconds = kstTime.getSeconds().toString().padStart(2, '0');
  
  const ampm = kstTime.getHours() >= 12 ? 'PM' : 'AM';

  return (
    <div className="relative overflow-hidden rounded-3xl p-5 border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.04)] bg-white/70 backdrop-blur-2xl">
      <div className="absolute -right-6 -bottom-6 p-6 opacity-5">
        <Clock className="w-32 h-32 text-indigo-600" />
      </div>
      <div className="relative z-10 flex flex-col gap-1">
        <div className="flex items-center gap-2 mb-1">
          <div className="p-1.5 bg-indigo-50 rounded-xl">
            <Clock className="w-5 h-5 text-indigo-600" />
          </div>
          <span className="font-bold text-sm text-neutral-600">{t('한국 표준시 (KST)')}</span>
        </div>
        <div className="flex items-baseline gap-2 mt-2">
          <span className="font-black text-4xl text-neutral-900 tracking-tighter">
            {hours}:{minutes}
          </span>
          <span className="font-bold text-lg text-indigo-600">
            {seconds}
          </span>
          <span className="font-bold text-sm text-neutral-500 ml-1">
            {ampm}
          </span>
        </div>
        <div className="text-neutral-500 text-xs font-medium mt-1">
          {kstTime.getFullYear()}년 {kstTime.getMonth() + 1}월 {kstTime.getDate()}일
        </div>
      </div>
    </div>
  );
}
