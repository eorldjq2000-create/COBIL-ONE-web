"use client";

import React from 'react';
import { Lock, ShieldAlert, ArrowLeft } from 'lucide-react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';

export default function PermissionGuard({ moduleName }: { moduleName?: string }) {
  const router = useLocalizedRouter();
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center animate-in fade-in zoom-in duration-500">
      <div className="relative p-8 max-w-md w-full bg-zinc-900/40 backdrop-blur-xl border border-red-900/30 rounded-3xl shadow-2xl flex flex-col items-center gap-6 overflow-hidden">
        {/* Glow effect behind icon */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 w-20 h-20 bg-gradient-to-br from-red-500/20 to-orange-500/10 rounded-2xl flex items-center justify-center border border-red-500/20 shadow-inner">
          <Lock className="w-10 h-10 text-red-500" />
          <ShieldAlert className="absolute -bottom-2 -right-2 w-8 h-8 text-orange-400 bg-zinc-900 rounded-full p-1" />
        </div>

        <div className="relative z-10 space-y-2">
          <h2 className="text-2xl font-bold text-white tracking-tight">
            {t('접근 권한 제한')}
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed max-w-[280px] mx-auto">
            {moduleName 
              ? t(`${moduleName} 모듈에 접근할 수 있는 등급이 아닙니다.`)
              : t('해당 메뉴에 접근할 수 있는 권한이 없습니다.')}
          </p>
        </div>

        <div className="relative z-10 w-full flex flex-col gap-3 mt-4">
          <button 
            onClick={() => router.push('/dashboard')}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-white dark:bg-neutral-950 hover:bg-zinc-200 text-black font-semibold rounded-xl transition-all shadow-md active:scale-95"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('대시보드로 돌아가기')}
          </button>
          
          <button 
            onClick={() => toast.success(t('관리자에게 권한 요청이 발송되었습니다.'))}
            className="w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium rounded-xl transition-all border border-zinc-700 active:scale-95"
          >
            {t('관리자에게 권한 요청')}
          </button>
        </div>
      </div>
    </div>
  );
}
