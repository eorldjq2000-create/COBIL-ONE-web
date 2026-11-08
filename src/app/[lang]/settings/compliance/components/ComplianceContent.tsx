'use client';

import React, { useState } from 'react';
import { ArrowLeft, Download } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateSecurityScore, SecurityControls } from '@/lib/securityScore';
import { toast } from 'sonner';

interface AuditLogEvent {
  id: string;
  action: string;
  actor: string;
  timestamp: string;
  ip: string;
}

const DEMO_INITIAL_LOGS: AuditLogEvent[] = [
  { id: 'LOG-001', action: '보안 규정 2FA 필수 정책 갱신', actor: '정대표(Master)', timestamp: '2026-08-04 14:20:10', ip: '211.184.192.1' },
  { id: 'LOG-002', action: '전자 근로계약서 서명 완료', actor: '김철수(Staff)', timestamp: '2026-08-04 11:05:44', ip: '112.216.48.5' },
];

export default function ComplianceContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const messageLabels = new Map([
    ["2단계 인증(2FA) 필수 적용 (30점)", t("2단계 인증(2FA) 필수 적용 (30점)")],
    ["허용 IP 접근 제한 (20점)", t("허용 IP 접근 제한 (20점)")],
    ["Firestore 필드 레벨 데이터 암호화 (20점)", t("Firestore 필드 레벨 데이터 암호화 (20점)")],
    ["90일 주기 비밀번호 변경 강제 (15점)", t("90일 주기 비밀번호 변경 강제 (15점)")],
    ["일일 스냅샷 자동 백업 (15점)", t("일일 스냅샷 자동 백업 (15점)")],
  ]);
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [controls, setControls] = useState<SecurityControls>({
    twoFactorAuth: true,
    ipRestriction: true,
    dbEncryption: true,
    passwordCycle: true,
    regularBackup: true,
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEvent[]>(() => isDemoMode ? DEMO_INITIAL_LOGS : []);
  const [searchQuery, setSearchQuery] = useState('');

  const score = calculateSecurityScore(controls);

  const filteredLogs = auditLogs.filter(l =>
    l.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
    l.actor.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // UTF-8 BOM (\uFEFF) 이 주입된 엑셀(CSV) 내보내기 (한글 깨짐 0% 보장)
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

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3 text-xs">
        <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-800 pb-2">{t('5대 보안 통제 항목 체크리스트')}</h3>
        <div className="space-y-2">
          {[
            { key: 'twoFactorAuth', label: '2단계 인증(2FA) 필수 적용 (30점)' },
            { key: 'ipRestriction', label: '허용 IP 접근 제한 (20점)' },
            { key: 'dbEncryption', label: 'Firestore 필드 레벨 데이터 암호화 (20점)' },
            { key: 'passwordCycle', label: '90일 주기 비밀번호 변경 강제 (15점)' },
            { key: 'regularBackup', label: '일일 스냅샷 자동 백업 (15점)' },
          ].map(item => (
            <label key={item.key} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-100 dark:border-neutral-800 cursor-pointer">
              <span className="font-bold text-neutral-700 dark:text-neutral-300">{messageLabels.get(item.label) ?? t('처리 중 오류가 발생했습니다')}</span>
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
