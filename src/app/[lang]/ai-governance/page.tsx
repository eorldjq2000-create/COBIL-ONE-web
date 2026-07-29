'use client';

import React from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import ValidationGuardConsole from '@/components/ai/ValidationGuardConsole';
import { useLanguage } from "@/contexts/LanguageContext";

export default function AiGovernancePage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin';

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('마스터 권한 전용 구역')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('AI 거버넌스 샌드박스는 마스터 관리자(Master/Admin)만 접근 가능합니다.')}</p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="p-8 max-w-5xl mx-auto">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-gray-500" />
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
              <ShieldCheck className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
              {t('AI 거버넌스 통합 관제소')}</h1>
            <p className="text-sm text-gray-500 mt-1">
              {t('차세대 지능형 AI 할루시네이션(환각) 완전 통제 3계층 아키텍처')}</p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-indigo-900 to-slate-900 rounded-3xl p-1 mb-8 shadow-2xl">
          <div className="bg-white dark:bg-neutral-950 rounded-[22px] overflow-hidden">
            <ValidationGuardConsole />
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
