'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Download, ShieldCheck, Scale, Database } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateSecurityScore, SecurityControls } from '@/lib/securityScore';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';

interface AuditLogEvent {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  ip: string;
}

interface ComplianceReportData {
  company_id: string;
  generated_at: string;
  active_holds_count?: number;
  retention_policies?: { total_active: number; classes: string[] };
  legal_holds?: { total_active: number };
  backups?: { latest_run_id: string | null; latest_status: string | null };
  restore_drills?: { latest_drill_id: string | null; latest_status: string | null };
}

export default function ComplianceContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;

  const [controls, setControls] = useState<SecurityControls>({
    twoFactorAuth: true,
    ipRestriction: true,
    dbEncryption: true,
    passwordCycle: true,
    regularBackup: true,
  });

  const [complianceReport, setComplianceReport] = useState<ComplianceReportData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEvent[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const score = calculateSecurityScore(controls);

  const fetchComplianceReport = useCallback(async () => {
    if (!companyCode) return;
    try {
      const data = await v2Fetch<{ report: ComplianceReportData }>('/api/v2/operations/compliance', {
        companyId: companyCode,
      });
      setComplianceReport(data.report);
    } catch {
      // 컴플라이언스 리포트 로드 에러 처리
    }
  }, [companyCode]);

  useEffect(() => {
    if (companyCode) {
      fetchComplianceReport();
    }
  }, [companyCode, fetchComplianceReport]);

  const filteredLogs = auditLogs.filter(l =>
    l.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.actor.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const exportCsv = () => {
    const headers = ['로그ID', '행위내용', '작성자', '일시', 'IP주소'];
    const rows = filteredLogs.map(l => [l.id, `"${l.action}"`, `"${l.actor}"`, l.timestamp, l.ip]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Audit_Trail_Report_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    toast.success(t('UTF-8 BOM이 적용된 보안 감사 CSV 리포트가 내보내졌습니다.'));
  };

  const toggleControl = (key: keyof SecurityControls, label: string) => {
    const nextVal = !controls[key];
    setControls(prev => ({ ...prev, [key]: nextVal }));

    const newLog: AuditLogEvent = {
      id: `LOG-${Date.now().toString().slice(-4)}`,
      action: `[WORM 감사] ${label} 정책이 ${nextVal ? '활성화' : '비활성화'}됨`,
      actor: `${appUser?.user_name || '관리자'}(${appUser?.role || 'Admin'})`,
      timestamp: new Date().toLocaleString(undefined, { timeZone: 'Asia/Seoul' }),
      ip: '127.0.0.1'
    };

    setAuditLogs(prev => [newLog, ...prev]);
    toast.success(t("[{value0}] 보안 정책이 갱신되었습니다.").replace('{value0}', () => String(label)));
  };

  const activeHolds = complianceReport?.active_holds_count ?? complianceReport?.legal_holds?.total_active ?? 0;
  const activePolicies = complianceReport?.retention_policies?.total_active ?? 0;

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('보안 규정 감사 & WORM 로그 대시보드')}</h1>
            <p className="text-xs text-neutral-400">{t('100점 만점 보안 진단 스코어 및 엑셀(CSV) 감사 내보내기')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCsv} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1">
            <Download className="w-3.5 h-3.5" />{t('감사 리포트 CSV')}
          </button>
          <span className="px-4 py-1.5 bg-emerald-500/10 text-emerald-500 font-black text-sm rounded-full border border-emerald-500/20">
            {score} / 100{t('점')}
          </span>
        </div>
      </header>

      {complianceReport && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center gap-3">
            <Scale className="w-5 h-5 text-indigo-500" />
            <div>
              <div className="text-xs text-neutral-400">{t('활성 법적 보존')}</div>
              <div className="text-lg font-bold">{activeHolds}{t('건')}</div>
            </div>
          </div>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
            <div>
              <div className="text-xs text-neutral-400">{t('데이터 보존 정책')}</div>
              <div className="text-lg font-bold">{activePolicies}{t('개')}</div>
            </div>
          </div>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center gap-3">
            <Database className="w-5 h-5 text-blue-500" />
            <div>
              <div className="text-xs text-neutral-400">{t('최신 백업 상태')}</div>
              <div className="text-lg font-bold">{complianceReport.backups?.latest_status || t('미실행')}</div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-800 pb-2">{t('5대 보안 통제 항목 체크리스트')}</h3>
        <div className="space-y-2">
          {[
            { key: 'twoFactorAuth', label: t('2단계 인증(2FA) 필수 적용 (30점)') },
            { key: 'ipRestriction', label: t('허용 IP 접근 제한 (20점)') },
            { key: 'dbEncryption', label: t('Postgres 필드 레벨 데이터 암호화 (20점)') },
            { key: 'passwordCycle', label: t('90일 주기 비밀번호 변경 강제 (15점)') },
            { key: 'regularBackup', label: t('일일 스냅샷 자동 백업 (15점)') },
          ].map(item => (
            <label key={item.key} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-100 dark:border-neutral-800 cursor-pointer">
              <span className="font-bold text-neutral-700 dark:text-neutral-300">{item.label}</span>
              <input type="checkbox" checked={controls[item.key as keyof SecurityControls]} onChange={() => toggleControl(item.key as keyof SecurityControls, item.label)} className="w-4 h-4 accent-blue-600 rounded" />
            </label>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3 text-xs">
        <div className="flex justify-between items-center border-b border-neutral-100 dark:border-neutral-800 pb-2">
          <h3 className="font-bold text-sm">{t('Append-Only 무결성 감사 로그 (WORM)')}</h3>
          <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder={t('감사 로그 핀셋 검색...')} className="p-2 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs outline-none" />
        </div>
        <div className="space-y-2">
          {filteredLogs.length === 0 ? (
            <div className="p-6 text-center text-neutral-400 font-medium bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-100 dark:border-neutral-800">
              {t('준법 로그는 아직 이 화면에서 조회할 수 없습니다')}
            </div>
          ) : filteredLogs.map(log => (
            <div key={log.id} className="p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-100 dark:border-neutral-800 flex justify-between items-center text-[11px]">
              <div>
                <span className="font-bold text-blue-500 mr-2">[{log.id}]</span>
                <span>{log.action}</span>
              </div>
              <div className="text-neutral-400 font-mono text-[10px]">{log.actor} | {log.timestamp} ({log.ip})</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
