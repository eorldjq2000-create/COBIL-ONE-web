"use client";

import React, { useState, useEffect } from "react";
import { ChevronUp, FileCheck, Clock, MessageSquare, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

export default function MobileSwipeDrawer() {
  const { t } = useLanguage();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  const [isOpen, setIsOpen] = useState(false);
  const [startY, setStartY] = useState<number | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // 우측/좌측 드로어 열림 시 스와이프 퀵 메뉴 자동 숨김 디스패치 수신
  useEffect(() => {
    const handleDrawerState = (e: CustomEvent) => {
      setIsDrawerOpen(e.detail?.open ?? document.body.classList.contains('drawer-open'));
    };
    window.addEventListener('mobile_drawer_state', handleDrawerState as EventListener);
    return () => window.removeEventListener('mobile_drawer_state', handleDrawerState as EventListener);
  }, []);

  const handleTouchStart = (e: React.TouchEvent) => {
    setStartY(e.touches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (startY === null) return;
    const endY = e.changedTouches[0].clientY;
    const diff = startY - endY;
    if (diff > 40) {
      setIsOpen(true);
    } else if (diff < -40) {
      setIsOpen(false);
    }
    setStartY(null);
  };

  return (
    <div 
      aria-hidden={isDrawerOpen}
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 transition-all duration-300 ${isDrawerOpen ? 'pointer-events-none opacity-0 translate-y-10' : 'pointer-events-auto opacity-100 translate-y-0'}`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Swipe Handle Indicator */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex flex-col items-center pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] bg-white/90 dark:bg-neutral-900/90 backdrop-blur-3xl border-t border-white/60 dark:border-neutral-800 rounded-t-2xl shadow-xl cursor-pointer"
      >
        <div className="w-10 h-1 bg-neutral-300 dark:bg-neutral-600 rounded-full mb-1" />
        <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800 dark:text-neutral-300">
          <ChevronUp className={`w-3.5 h-3.5 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
          <span>{isOpen ? t('접기') : t('스와이프 퀵 메뉴')}</span>
        </div>
      </div>

      {/* Swipe-Up Quick Actions Drawer Body */}
      {isOpen && (
        <div className="bg-white/90 dark:bg-neutral-900/90 backdrop-blur-3xl border-t border-neutral-200 dark:border-neutral-800 p-4 space-y-3 shadow-2xl animate-in slide-in-from-bottom duration-300">
          <div className="flex justify-between items-center pb-2 border-b border-neutral-100 dark:border-neutral-800">
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">⚡ {t('모바일 퀵 액션')}</h4>
            <button onClick={() => setIsOpen(false)} className="p-1 text-neutral-400">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Link 
              href={`/${lang}/approval?tab=pending`}
              onClick={() => setIsOpen(false)}
              className="flex flex-col items-center justify-center p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-100 dark:border-blue-900/50 hover:bg-blue-100 transition-colors"
            >
              <FileCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-1" />
              <span className="text-xs font-bold text-blue-900 dark:text-blue-200">{t('sub.approval.pending')}</span>
            </Link>

            <Link 
              href={`/${lang}/hr?tab=attendance`}
              onClick={() => setIsOpen(false)}
              className="flex flex-col items-center justify-center p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl border border-emerald-100 dark:border-emerald-900/50 hover:bg-emerald-100 transition-colors"
            >
              <Clock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-1" />
              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">{t('sub.hr.attendance')}</span>
            </Link>

            <Link 
              href={`/${lang}/board/notice`}
              onClick={() => setIsOpen(false)}
              className="flex flex-col items-center justify-center p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl border border-amber-100 dark:border-amber-900/50 hover:bg-amber-100 transition-colors"
            >
              <MessageSquare className="w-5 h-5 text-amber-600 dark:text-amber-400 mb-1" />
              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">{t('nav.companyNotice')}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
