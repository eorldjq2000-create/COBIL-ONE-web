'use client';

import React from 'react';
import Link from "next/link";
import { ArrowLeft, ShieldCheck, FileCheck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface EnterpriseHeaderProps {
  onOpenFormModal: () => void;
}

export default function EnterpriseHeader({ onOpenFormModal }: EnterpriseHeaderProps) {
  const { t } = useLanguage();

  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center gap-4">
        <Link href="/approval" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
          <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-purple-600" />
            {t('엔터프라이즈 자동 전결 승인 (Enterprise Multi-Step Approval)')}
          </h1>
          <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
            {t('금액 기준(500만/3,000만/1억 이상) 다단계 전결선 자동 생성 및 직인 승인 엔진')}
          </p>
        </div>
      </div>

      <button
        onClick={onOpenFormModal}
        className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition"
      >
        <FileCheck className="w-4 h-4" />
        {t('자동 전결 기안 등록')}
      </button>
    </header>
  );
}
