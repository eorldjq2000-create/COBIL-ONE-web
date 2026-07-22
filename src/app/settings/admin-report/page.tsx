"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { auth } from "@/lib/firebase";
import { Lock, ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import AdminReportMetricsCard from "@/components/settings/AdminReportMetricsCard";

export default function AdminReportPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [report, setReport] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";

  const fetchReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/settings/admin-report", {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.status === 403) {
        setError("[보안 거부] 최고 관리자(master/admin) 권한만 접근 가능합니다.");
        setLoading(false);
        return;
      }

      if (!res.ok) throw new Error("리포트 로드 실패");
      const data = await res.json();
      setReport(data.report);
    } catch (err: any) {
      setError(err.message || "데이터 로드 실패");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (appUser) {
      fetchReport();
    }
  }, [appUser]);

  if (!isMasterOrAdmin || error) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col items-center justify-center p-6">
        <div className="bg-white dark:bg-neutral-900 border border-red-200 dark:border-red-900/50 rounded-3xl p-8 max-w-md w-full text-center shadow-xl">
          <div className="w-16 h-16 bg-red-100 dark:bg-red-950/50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8 text-red-600 dark:text-red-400" />
          </div>
          <h2 className="text-xl font-extrabold text-neutral-900 dark:text-white mb-2">
            {t('최고 관리자 전용 영역')}
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
            {error || "[보안 거부] 이 심층 경영 통제실은 master/admin 최고 관리자 계정으로 로그인했을 때만 접근 가능합니다."}
          </p>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 rounded-xl font-bold text-sm hover:opacity-90 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('대시보드로 돌아가기')}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 rounded-md text-xs font-extrabold">
              👑 {t('최고 관리자 전용')}
            </span>
          </div>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
            {t('시스템 심층 리포트 & 경영 통제실')}
          </h1>
        </div>
        <button
          onClick={fetchReport}
          className="flex items-center gap-2 px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-sm font-bold text-neutral-700 dark:text-neutral-300 transition shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('새로고침')}</span>
        </button>
      </div>

      {report && <AdminReportMetricsCard report={report} onCreditUpdated={fetchReport} />}
    </div>
  );
}
