"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Database, RefreshCw, Clock, ShieldAlert, Sparkles, Download } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2Fetch } from "@/lib/v2/client";

interface BackupRecord {
  id: string;
  status: "PROCESSING" | "SUCCESS" | "FAILED" | string;
  requested_by_name?: string;
  backup_type?: string;
  created_at?: string;
  started_at?: string;
  completed_at?: string | null;
  updated_at?: string;
  s3_path?: string;
  file_path?: string;
  object_key?: string;
  total_count?: number;
  total_bytes?: number;
  size_bytes?: number;
  download_url?: string | null;
}

export default function BackupsContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const companyCode = appUser?.company_code;
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const isAdminOrMaster = appUser?.role === "admin" || appUser?.role === "master";

  const fetchBackupHistory = useCallback(async () => {
    if (!companyCode) return;
    setLoading(true);
    try {
      const data = await v2Fetch<{ backups: BackupRecord[] }>("/api/v2/operations/backups", {
        companyId: companyCode,
      });
      setBackups(data.backups || []);
    } catch {
      toast.error(t("백업 기록을 불러오는 데 실패했습니다."));
    } finally {
      setLoading(false);
    }
  }, [companyCode]);

  useEffect(() => {
    if (companyCode) fetchBackupHistory();
  }, [companyCode, fetchBackupHistory]);

  const handleTriggerBackup = async () => {
    if (triggering || !companyCode) return;
    setTriggering(true);
    try {
      await v2Fetch("/api/v2/operations/backups", {
        method: "POST",
        companyId: companyCode,
        headers: {
          "Idempotency-Key": idempotencyKeyRef.current,
        },
      });
      idempotencyKeyRef.current = crypto.randomUUID();
      toast.success(t("데이터베이스 백업이 성공적으로 생성되었습니다."));
      await fetchBackupHistory();
    } catch (err: any) {
      if (err?.code === 'MFA_REQUIRED' || err?.status === 403) {
        toast.error(t("백업 생성을 위해 2단계 인증(MFA)이 필요합니다."));
      } else {
        toast.error(err?.message || t("백업 요청 중 오류가 발생했습니다."));
      }
    } finally {
      setTriggering(false);
    }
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
        <button onClick={handleTriggerBackup} disabled={triggering} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20">
          <Sparkles className="w-5 h-5" />
          {triggering ? t('백업 생성 중...') : t('지금 백업 생성')}
        </button>
      </div>
      <div className="bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 rounded-3xl p-5 mb-8 flex items-start gap-4">
        <Database className="w-6 h-6 text-blue-600 dark:text-blue-400 mt-1 flex-shrink-0" />
        <div>
          <h4 className="font-bold text-blue-900 dark:text-blue-300">{t('회사 데이터 JSON 내보내기 및 클라우드 보관')}</h4>
          <p className="text-blue-700 dark:text-blue-400 text-sm mt-1 leading-relaxed">{t('Postgres 백업 엔진을 통해 회사의 원장 데이터를 암호화하여 안전하게 보관합니다. 백업 생성 및 복구 드릴은 2단계 인증(MFA) 검증 후 실행됩니다.')}</p>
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
                  <th className="p-4">{t('데이터 건수')}</th>
                  <th className="p-4">{t('파일 크기')}</th>
                  <th className="p-4">{t('저장 경로')}</th>
                  <th className="p-4">{t('요청자')}</th>
                  <th className="p-4">{t('생성 일시')}</th>
                  <th className="p-4 pr-6 text-right">{t('다운로드')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                {backups.map(record => (
                  <tr key={record.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/10 transition-colors">
                    <td className="p-4 font-mono text-neutral-900 dark:text-white">{record.id}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                        record.status === 'SUCCESS' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' :
                        record.status === 'PROCESSING' || record.status === 'PENDING' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400' :
                        'bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400'
                      }`}>
                        {record.status === 'SUCCESS' ? t('백업 성공') : record.status === 'PROCESSING' || record.status === 'PENDING' ? t('백업 중...') : t('백업 실패')}
                      </span>
                    </td>
                    <td className="p-4 text-neutral-700 dark:text-neutral-300">{new Intl.NumberFormat().format(record.total_count ?? 0)}{t('건')}</td>
                    <td className="p-4 text-neutral-700 dark:text-neutral-300">{(((record.size_bytes ?? record.total_bytes ?? 0)) / 1024).toFixed(1)} KB</td>
                    <td className="p-4 font-mono text-xs text-neutral-500 select-all">{record.object_key || record.file_path || record.s3_path || '-'}</td>
                    <td className="p-4 text-neutral-700 dark:text-neutral-300">{record.requested_by_name || record.backup_type || '-'}</td>
                    <td className="p-4 text-neutral-500">{record.started_at || record.created_at ? new Date(record.started_at || record.created_at!).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : '-'}</td>
                    <td className="p-4 pr-6 text-right">
                      {record.status === 'SUCCESS' && record.download_url ? (
                        <a href={record.download_url} target="_blank" rel="noopener noreferrer" download className="inline-flex items-center gap-1 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 dark:text-blue-300 rounded-lg text-xs font-bold transition-colors">
                          <Download className="w-3.5 h-3.5" />
                          {t('다운로드')}
                        </a>
                      ) : (
                        <span className="text-neutral-400 text-xs">-</span>
                      )}
                    </td>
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
