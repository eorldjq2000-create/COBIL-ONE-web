"use client";

import React from 'react';
import { Construction, ArrowLeft, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';

interface UnderConstructionProps {
  title?: string;
  description?: string;
}

export default function UnderConstruction({
  title,
  description
}: UnderConstructionProps) {
  const { t, lang } = useLanguage();

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-8 md:p-12 max-w-lg w-full shadow-xl flex flex-col items-center">
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 rounded-2xl text-amber-500 mb-6">
          <Construction className="w-12 h-12 animate-bounce" />
        </div>

        <span className="px-3 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-bold text-xs rounded-full mb-3 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5" />
          {t('시스템 연동 고도화 진행 중')}
        </span>

        <h2 className="text-2xl font-black text-neutral-900 dark:text-white mb-2">
          {title || t('모듈 기능 고도화 준비 중')}
        </h2>

        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-8 leading-relaxed">
          {description || t('현재 해당 기능의 데이터베이스 연동 및 보안 검증 작업이 진행 중입니다. 빠르게 서비스를 제공할 수 있도록 준비하겠습니다.')}
        </p>

        <Link
          href={`/${lang}/dashboard`}
          className="flex items-center gap-2 px-6 py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl shadow-md hover:opacity-90 transition-all text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('통합 대시보드로 돌아가기')}</span>
        </Link>
      </div>
    </div>
  );
}
