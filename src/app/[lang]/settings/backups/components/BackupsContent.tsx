"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Database, RefreshCw, Clock, ShieldAlert, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface BackupRecord {
  id: string;
  status: "PROCESSING" | "SUCCESS" | "FAILED";
  requested_by_name: string;
  created_at: string;
  updated_at: string;
  s3_path: string;
}

export default function BackupsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const isAdminOrMaster = appUser?.role === "admin" || appUser?.role === "master";

  useEffect(() => {
    if (appUser?.company_code) fetchBackupHistory();
  }, [appUser?.company_code]);

  const fetchBackupHistory = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem("firebaseToken") || "";
      const res = await fetch("/api/settings/backups", { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error("Failed to fetch backup history");
      const data = await res.json();
      setBackups(data.backups || []);
    } catch {
      toast.error(t("백업 기록을 불러오는 데 실패했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerBackup = () => {
    toast.info(t("백업 기능 준비 중입니다."));
  };

  if (!isAdminOrMaster) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6"><ShieldAlert className="w-12 h-12 text-red-500" /></div>
        <h2 className="text-2xl font-bold mb-4">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 max-w-md">{t('데이터베이스 백업 및 인프라 복구 제어 권한은 최고관리자(Master) 또는 시스템관리자(Admin) 전용입니다.')}</p>
      </div>
    );
  }

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3"><Database className="w-8 h-8 text-blue-600" />{t('재해 복구 및 DB 백업 통제소')}</h1>
        </div>
        <button onClick={handleTriggerBackup} disabled className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20 cursor-not-allowed">
          <Sparkles className="w-5 h-5" />
          {t('백업 기능 준비 중')}
        </button>
      </div>
      <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-3xl p-5 mb-8 flex items-start gap-4">
        <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400 mt-1 flex-shrink-0" />
        <div>
          <h4 className="font-bold text-amber-800 dark:text-amber-300">{t('백업 기능 준비 중')}</h4>
          <p className="text-amber-700 dark:text-amber-400 text-sm mt-1 leading-relaxed">{t('현재 클라우드 재해 복구 백업 인프라를 정비 중입니다. 기능이 활성화될 때까지 잠시 기다려주세요.')}</p>
        </div>
      </div>
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-sm p-6">
        <div className="flex items-center justify-between mb-6">
          <h3 className="font-bold text-lg flex items-center gap-2"><Clock className="w-5 h-5 text-neutral-400" />{t('백업 이력 및 상태 추적')}</h3>
          <button onClick={fetchBackupHistory} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"><RefreshCw className="w-4 h-4 text-neutral-500" /></button>
        </div>
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="font-semibold text-sm">{t('백업 이력을 로드 중입니다...')}</p>
          </div>
        ) : backups.length === 0 ? (
          <div className="text-center py-20 text-neutral-400">
            <Database className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
            <p className="font-semibold">{t('실행된 데이터베이스 백업 이력이 존재하지 않습니다.')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 uppercase font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="p-4">{t('백업 ID')}</th>
                  <th className="p-4">{t('상태')}</th>
                  <th className="p-4">{t('S3 저장 경로')}</th>
                  <th className="p-4">{t('요청자')}</th>
                  <th className="p-4">{t('요청 시각')}</th>
                  <th className="p-4 pr-6 text-right">{t('수행 시각')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                {backups.map(record => (
                  <tr key={record.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/10 transition-colors">
                    <td className="p-4 font-mono text-neutral-900 dark:text-white">{record.id}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                        record.status === 'SUCCESS' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' :
                        record.status === 'PROCESSING' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400' :
                        'bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400'
                      }`}>
                        {record.status === 'SUCCESS' ? '백업 성공' : record.status === 'PROCESSING' ? '백업 중...' : '백업 실패'}
                      </span>
                    </td>
                    <td className="p-4 font-mono text-xs text-neutral-500 select-all">{record.s3_path}</td>
                    <td className="p-4 text-neutral-700 dark:text-neutral-300">{record.requested_by_name}</td>
                    <td className="p-4 text-neutral-500">{new Date(record.created_at).toLocaleString()}</td>
                    <td className="p-4 pr-6 text-right text-neutral-500">{record.updated_at ? new Date(record.updated_at).toLocaleString() : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
