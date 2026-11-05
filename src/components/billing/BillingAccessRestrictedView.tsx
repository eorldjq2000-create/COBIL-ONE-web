'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft, Building2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function BillingAccessRestrictedView() {
  const { t, lang } = useLanguage();

  return (
    <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-12 animate-in fade-in duration-500">
      <div className="max-w-xl mx-auto my-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 md:p-12 text-center shadow-xl space-y-6">
        <div className="w-16 h-16 mx-auto bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center border border-amber-200 dark:border-amber-900/50">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t('회사 최고 관리자(대표이사) 전용 메뉴입니다')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            {t('보안 및 결제 수단 보호를 위해 구독 플랜 변경, 모듈 구매, AI 토큰 충전 및 결제 정보 관리는 회사의 마스터 관리자(대표이사)만 접근할 수 있습니다.')}
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/40 rounded-2xl p-4 text-xs text-slate-600 dark:text-slate-300 border border-slate-100 dark:border-slate-800 flex items-center gap-3 text-left">
          <Building2 className="w-6 h-6 text-blue-500 shrink-0" />
          <span>
            {t('플랜 업그레이드나 추가 모듈이 필요하신 경우, 사내 마스터 관리자에게 요청해 주세요.')}
          </span>
        </div>

        <div className="pt-4 flex justify-center">
          <Link
            href={`/${lang}/dashboard`}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-lg shadow-blue-500/20 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('대시보드로 돌아가기')}
          </Link>
        </div>
      </div>
    </main>
  );
}
