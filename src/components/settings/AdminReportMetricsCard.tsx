"use client";

import React, { useState } from "react";
import { ShieldCheck, Users, BrainCircuit, Database, Sparkles, CreditCard, CheckCircle2 } from "lucide-react";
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
  onCreditUpdated?: () => void;
}

export default function AdminReportMetricsCard({ report, onCreditUpdated }: AdminReportMetricsCardProps) {
  const { t, formatCurrency } = useLanguage();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [customCredit, setCustomCredit] = useState<string>("10000");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleUpdateCredit = async () => {
    const amount = Number(customCredit);
    if (isNaN(amount) || amount < 0) {
      alert(t('유효한 숫자를 키패드로 입력해 주세요.'));
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/settings/admin-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creditAmount: amount,
          companyCode: report.companyCode
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "수정 실패");

      setMessage(data.message || t('키패드로 지정한 크레딧이 적용되었습니다.'));
      setTimeout(() => {
        setIsModalOpen(false);
        if (onCreditUpdated) onCreditUpdated();
      }, 1000);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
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
            <span>{t('최대 한도')}: {report.maxStaffLimit}명</span>
          </div>
        </div>

        {/* Card 2: AI 토큰 & 보유 크레딧 키패드 지정 영역 */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition relative">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('보유 크레딧 & AI 토큰')}</span>
            <BrainCircuit className="w-5 h-5 text-purple-500" />
          </div>
          <div className="text-2xl font-extrabold text-neutral-900 dark:text-white mb-1">
            {report.remainingAiTokens.toLocaleString()} <span className="text-xs font-normal text-neutral-400">Credits</span>
          </div>
          <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden my-2">
            <div 
              className="bg-purple-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min((report.remainingAiTokens / report.totalAiMonthlyLimit) * 100, 100)}%` }}
            />
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="mt-2 w-full py-1.5 bg-purple-100 dark:bg-purple-950/60 hover:bg-purple-200 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>{t('키패드로 크레딧 직접 지정')}</span>
          </button>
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

        {/* Card 4: 보안 컴플라이언스 */}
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

      {/* 키패드 직접 입력 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">
                {t('크레딧 키패드 수량 지정')}
              </h3>
            </div>
            
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t('관리자가 키패드로 원하는 부여 크레딧 수량을 직접 입력합니다.')}
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
                {t('지정할 크레딧/토큰 수량')}
              </label>
              <input
                type="number"
                value={customCredit}
                onChange={(e) => setCustomCredit(e.target.value)}
                placeholder="예: 10000"
                className="w-full px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-lg font-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            {message && (
              <div className="p-3 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setIsModalOpen(false)}
                className="flex-1 py-2.5 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold text-sm rounded-xl hover:opacity-80 transition"
              >
                {t('취소')}
              </button>
              <button
                onClick={handleUpdateCredit}
                disabled={loading}
                className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm rounded-xl transition shadow-md disabled:opacity-50"
              >
                {loading ? t('적용 중...') : t('키패드 지정 완료')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
