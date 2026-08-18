"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { POLICY_CONTENTS } from "@/components/PolicyModal";

export default function PrivacyContent() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto bg-white dark:bg-black rounded-2xl shadow-sm p-8 border border-gray-200 dark:border-neutral-800">
        <Link href="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 mb-8 font-medium">
          <ArrowLeft className="w-4 h-4 mr-2" />
          {t('메인으로 돌아가기')}
        </Link>
        
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-8">
          {t('개인정보 수집 및 이용 동의')}
        </h1>
        
        <div className="prose dark:prose-invert max-w-none text-gray-600 dark:text-gray-400">
          <div className="whitespace-pre-wrap text-sm md:text-base leading-relaxed font-mono bg-gray-50 dark:bg-neutral-900/50 p-6 rounded-xl border border-gray-100 dark:border-neutral-800">
            {POLICY_CONTENTS.privacy}
          </div>
        </div>
      </div>
    </div>
  );
}
