"use client";

import React, { useState, useEffect } from 'react';
import { ArrowLeft, Lock, Download } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { v2Fetch } from '@/lib/v2/client';

interface WormAuditEvent {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  actor_id: string | null;
  occurred_at: string;
  after_hash_hex: string | null;
}

export default function WormComplianceContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [logs, setLogs] = useState<WormAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const companyCode = appUser?.company_code;

  useEffect(() => {
    if (!companyCode) {
      setLoading(false);
      return;
    }

    let active = true;
    const fetchWormLogs = async () => {
      try {
        const res = await v2Fetch<{ events: WormAuditEvent[] }>('/api/v2/operations/audit?limit=50');
        if (active) {
          setLogs(res?.events || []);
        }
      } catch (error) {
        console.error('[WORM Logs] Fetch error:', error);
        toast.error(t('감사 로그를 불러오지 못했습니다.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchWormLogs();
    return () => {
      active = false;
    };
  }, [companyCode, t]);

  const exportWORMLogsCSV = () => {
    if (logs.length === 0) {
      toast.error(t('내보낼 감사 로그 데이터가 없습니다.'));
      return;
    }

    const headers = ['로그ID', '행위유형', '대상모듈', '대상ID', '작업자UID', '시각', 'SHA256_체크섬'];
    const rows = logs.map((l) => [
      l.id,
      l.action || '',
      l.resource_type || '',
      l.resource_id || '',
      l.actor_id || '',
      l.occurred_at || '',
      l.after_hash_hex || '',
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.map((c) => `"${c || ''}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const now = new Date();
    const kstDateStr = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    link.setAttribute('download', `WORM_Audit_Logs_${kstDateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(t('WORM 감사 로그가 성공적으로 내보내졌습니다.'));
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('WORM 사양 보안/감사 무결성 트래킹')}</h1>
            <p className="text-xs text-neutral-400">{t('SHA-256 체인 해시 기반 금융/컴플라이언스 영구 무결성 감사 이력 (수정/삭제 불가능)')}</p>
          </div>
        </div>

        <button
          onClick={exportWORMLogsCSV}
          className="py-2.5 px-4 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl shadow flex items-center gap-2 transition"
        >
          <Download className="w-4 h-4" />
          {t('WORM 감사 로그 CSV 내보내기')}
        </button>
      </header>

      {loading ? (
        <div className="p-8 text-center text-slate-400 font-bold">{t('감사 로그를 불러오는 중...')}</div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left text-xs">
              <thead className="bg-slate-100 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800">
                <tr>
                  <th className="p-3.5">{t('시각')}</th>
                  <th className="p-3.5">{t('행위 유형')}</th>
                  <th className="p-3.5">{t('모듈 및 대상ID')}</th>
                  <th className="p-3.5">{t('작업자 UID')}</th>
                  <th className="p-3.5">{t('SHA256_체크섬')}</th>
                  <th className="p-3.5">{t('잠금 상태')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-neutral-800">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      {t('기록된 WORM 감사 로그가 없습니다.')}
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => {
                    const action = l.action || '-';
                    const targetModule = l.resource_type || '-';
                    const targetId = l.resource_id || '-';
                    const operatorUid = l.actor_id || '-';
                    const checksum = l.after_hash_hex || '-';
                    const time = l.occurred_at || '-';

                    return (
                      <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-neutral-850">
                        <td className="p-3.5 text-slate-500 font-mono">{time}</td>
                        <td className="p-3.5 font-bold">
                          <span className={`px-2 py-0.5 rounded text-[11px] ${
                            action === 'DELETE' ? 'bg-rose-100 text-rose-700' :
                            action === 'CREATE' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                          }`}>
                            {action}
                          </span>
                        </td>
                        <td className="p-3.5 font-medium text-slate-800 dark:text-white">[{targetModule}] {targetId}</td>
                        <td className="p-3.5 text-slate-500 font-mono">{operatorUid}</td>
                        <td className="p-3.5 font-mono text-[10px] text-indigo-600 dark:text-indigo-400 truncate max-w-[200px]" title={checksum}>
                          {checksum}
                        </td>
                        <td className="p-3.5">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                            <Lock className="w-3 h-3" />
                            {t('영구 잠금(WORM)')}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
