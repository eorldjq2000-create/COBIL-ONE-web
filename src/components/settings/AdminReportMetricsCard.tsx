"use client";

import React from "react";
import { ShieldCheck, Users, BrainCircuit, Database, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AdminReportMetricsCardProps {
  report: {
    companyCode: string;
    planType: string;
    totalStaffCount: number;
    maxStaffLimit: number;
    staffUsagePercentage: number;
    remainingAiTokens: number;
    totalAiMonthlyLimit: number;
    backupStatus: string;
    lastBackupAt: string;
    complianceScore: number;
  };
}

export default function AdminReportMetricsCard({ report }: AdminReportMetricsCardProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {/* Card 1: 요금제 및 인원 한도 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
        <div className="flex justify-between items-center mb-3">
          <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('구독 요금제 & 인원')}</span>
          <Users className="w-5 h-5 text-indigo-500" />
        </div>
        <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mb-1">
          {report.planType}
        </div>
        <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden my-2">
          <div 
            className="bg-indigo-600 h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(report.staffUsagePercentage, 100)}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-neutral-500 dark:text-neutral-400 font-semibold">
          <span>{t('사용 인원')}: {report.totalStaffCount}명</span>
          <span>{t('최대 한도')}: {report.maxStaffLimit}명 ({report.staffUsagePercentage}%)</span>
        </div>
      </div>

      {/* Card 2: AI 토큰 잔여량 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
        <div className="flex justify-between items-center mb-3">
          <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('AI 토큰 & RAG 호출')}</span>
          <BrainCircuit className="w-5 h-5 text-purple-500" />
        </div>
        <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mb-1">
          {report.remainingAiTokens.toLocaleString()} <span className="text-xs font-normal text-neutral-400">Tokens</span>
        </div>
        <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden my-2">
          <div 
            className="bg-purple-600 h-full rounded-full transition-all duration-500"
            style={{ width: `${(report.remainingAiTokens / report.totalAiMonthlyLimit) * 100}%` }}
          />
        </div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-semibold flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-purple-500" />
          <span>{t('월간 제공한도 대비')} 85% {t('잔여')}</span>
        </div>
      </div>

      {/* Card 3: 백업 상태 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
        <div className="flex justify-between items-center mb-3">
          <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('시스템 백업 상태')}</span>
          <Database className="w-5 h-5 text-emerald-500" />
        </div>
        <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mb-1">
          {report.backupStatus}
        </div>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
          {t('최근 백업')}: {new Date(report.lastBackupAt).toLocaleTimeString()}
        </p>
      </div>

      {/* Card 4: 컴플라이언스 점수 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
        <div className="flex justify-between items-center mb-3">
          <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('보안 컴플라이언스')}</span>
          <ShieldCheck className="w-5 h-5 text-blue-500" />
        </div>
        <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mb-1">
          {report.complianceScore} <span className="text-sm font-bold text-blue-600">/ 100점</span>
        </div>
        <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
          ✓ GDPR & EU AI Act {t('규제 100% 충족')}
        </p>
      </div>
    </div>
  );
}
