"use client";

import React, { useState, useEffect } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import PermissionGuard from "@/components/PermissionGuard";
import { ArrowLeft, ShieldCheck, Lock, Hash, Search, Download } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { collection, query, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toast } from 'sonner';

export default function EnterpriseCompliancePage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // WORM 감사 로그 실시간 구독 및 useEffect 이탈 시 unsubscribe Cleanup 메모리 보호
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const company_code = appUser.company_code;
    const q = query(
      collection(db, 'Companies', company_code, 'WORM_Audit_Logs'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setLogs(list);
        setLoading(false);
      },
      (error) => {
        console.error('[WORM Logs] Subscription error:', error);
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [appUser?.company_code]);

  // UTF-8 BOM CSV 아카이빙 내보내기
  const exportWORMLogsCSV = () => {
    if (logs.length === 0) {
      toast.error(t('내보낼 감사 로그 데이터가 없습니다.'));
      return;
    }

    const headers = ['로그ID', '행위유형', '대상모듈', '대상ID', '작업자UID', '시각', 'SHA256_체크섬'];
    const rows = logs.map((l) => [
      l.id,
      l.actionType,
      l.targetModule,
      l.targetId,
      l.operator_uid,
      l.timestamp,
      l.worm_hash,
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
    <SubscriptionGuard moduleId="hr">
      <PermissionGuard permissionKey="canManageSettings" fallback={
        <div className="p-12 text-center text-red-500 font-bold bg-white dark:bg-neutral-900 rounded-3xl m-6 border border-red-200">
          {t('접근 권한이 없습니다. 최고 관리자(Master/Admin)만 WORM 감사 로그를 조회할 수 있습니다.')}
        </div>
      }>
        <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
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
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-neutral-800/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-800">
                <tr>
                  <th className="p-3.5">{t('시각')}</th>
                  <th className="p-3.5">{t('행위 유형')}</th>
                  <th className="p-3.5">{t('모듈 및 대상ID')}</th>
                  <th className="p-3.5">{t('작업자 UID')}</th>
                  <th className="p-3.5">{t('SHA-256 WORM 체크섬')}</th>
                  <th className="p-3.5">{t('잠금 상태')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-neutral-800">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400">{t('적재된 WORM 감사 로그가 없습니다.')}</td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-neutral-850">
                      <td className="p-3.5 text-slate-500 font-mono">{l.timestamp}</td>
                      <td className="p-3.5 font-bold">
                        <span className={`px-2 py-0.5 rounded text-[11px] ${
                          l.actionType === 'DELETE' ? 'bg-rose-100 text-rose-700' :
                          l.actionType === 'CREATE' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {l.actionType}
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-slate-800 dark:text-white">[{l.targetModule}] {l.targetId}</td>
                      <td className="p-3.5 text-slate-500 font-mono">{l.operator_uid}</td>
                      <td className="p-3.5 font-mono text-[10px] text-indigo-600 dark:text-indigo-400 truncate max-w-[200px]" title={l.worm_hash}>
                        {l.worm_hash}
                      </td>
                      <td className="p-3.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                          <Lock className="w-3 h-3" />
                          {t('영구 잠금(WORM)')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </PermissionGuard>
    </SubscriptionGuard>
  );
}
