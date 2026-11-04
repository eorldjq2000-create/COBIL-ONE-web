'use client';

import React, { useState } from 'react';
import { Landmark, RefreshCw, Link2Off, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { useBankCodefConnection, BankSyncResult } from '@/hooks/finance/useBankCodefConnection';
import { SUPPORTED_BANK_ORGANIZATIONS, BANK_ORGANIZATION_NAMES } from '@/lib/codef/codefOrganizations';

export default function BankAutoCollectPanel({ onSyncCompleted }: { onSyncCompleted?: () => void }) {
  const { t } = useLanguage();
  const {
    state, isLoading, isSyncing, isConnecting, isDisconnecting,
    connectAccount, disconnectAccount, syncTransactions,
  } = useBankCodefConnection();

  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [selectedOrg, setSelectedOrg] = useState<string>(SUPPORTED_BANK_ORGANIZATIONS[0]);
  const [accountNo, setAccountNo] = useState('');
  const [alias, setAlias] = useState('');
  const [syncResult, setSyncResult] = useState<BankSyncResult | null>(null);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountNo.trim()) return toast.error(t('계좌번호를 입력해주세요.'));
    const res = await connectAccount({
      organization: selectedOrg, accountNo: accountNo.trim(), alias: alias.trim() || undefined,
    });
    if (res.success) {
      toast.success(t('은행 계좌가 성공적으로 연결되었습니다.'));
      setAccountNo('');
      setAlias('');
    } else {
      toast.error(t('은행 계좌 연결에 실패했습니다.'));
    }
  };

  const handleDisconnect = async (org: string) => {
    if (!window.confirm(t('연결을 해제하시겠습니까? 저장된 거래내역은 유지됩니다.'))) return;
    const res = await disconnectAccount(org);
    if (res.success) toast.success(t('은행 계좌 연결이 해제되었습니다.'));
    else toast.error(t('연결 해제 중 오류가 발생했습니다.'));
  };

  const handleSync = async () => {
    const diffDays = Math.round((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 92) return toast.error(t('조회 기간은 최대 92일(약 3개월)까지 가능합니다.'));
    const res = await syncTransactions({ from, to });
    if (res.success && res.data) {
      setSyncResult(res.data);
      toast.success(t('은행 거래내역 동기화가 완료되었습니다.'));
      if (onSyncCompleted) onSyncCompleted();
    } else {
      toast.error(t('동기화 실패 또는 권한이 없습니다.'));
    }
  };

  if (isLoading) return <div className="p-4 text-xs text-neutral-400 text-center">{t('은행 연결 상태 확인 중...')}</div>;

  if (!state?.enabled) {
    return (
      <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl flex items-center gap-3 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <span>{t('은행 자동 수집은 관리자 설정 후 사용할 수 있습니다. 지금은 엑셀 업로드로 반영하세요.')}</span>
      </div>
    );
  }

  const numFmt = new Intl.NumberFormat('ko-KR');

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <Landmark className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{t('은행 거래내역 자동 수집')}</h2>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
          <CheckCircle2 className="w-4 h-4" />
          <span>{state.connected ? t('연결됨') : t('연결 대기')}</span>
        </div>
      </div>

      {state.connected ? (
        <div className="space-y-3">
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 border border-neutral-100 dark:border-neutral-800 rounded-xl">
            {state.accounts.map((acc) => {
              const bankName = (BANK_ORGANIZATION_NAMES as Record<string, string>)[acc.organization] || acc.organization;
              return (
                <div key={acc.organization} className="p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-neutral-800 dark:text-neutral-200">{bankName}</span>
                    <span className="ml-2 text-neutral-500">{acc.account_masked}</span>
                    <span className="ml-2 text-[11px] text-neutral-400">({acc.connected_at.slice(0, 10)})</span>
                  </div>
                  <button type="button" onClick={() => handleDisconnect(acc.organization)} disabled={isDisconnecting}
                    className="flex items-center gap-1 px-2.5 py-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition">
                    <Link2Off className="w-3.5 h-3.5" /><span>{t('연결 해제')}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-600 dark:text-neutral-400">{t('기간')}</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="p-1.5 border rounded-lg text-xs bg-transparent" />
              <span>~</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="p-1.5 border rounded-lg text-xs bg-transparent" />
            </div>
            <button type="button" onClick={handleSync} disabled={isSyncing}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? t('동기화 중...') : t('동기화')}</span>
            </button>
          </div>

          {syncResult && (
            <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 rounded-xl text-xs text-blue-700 dark:text-blue-300">
              {t('동기화 결과')}: {t('가져옴')} {numFmt.format(syncResult.fetched)} · {t('새로 저장')} {numFmt.format(syncResult.inserted)} · {t('이미 있음')} {numFmt.format(syncResult.duplicates)}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleConnect} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <label className="block text-neutral-500 mb-1">{t('은행 선택')}</label>
              <select value={selectedOrg} onChange={(e) => setSelectedOrg(e.target.value)} className="w-full p-2 border rounded-lg bg-transparent">
                {SUPPORTED_BANK_ORGANIZATIONS.map((code) => (
                  <option key={code} value={code}>{BANK_ORGANIZATION_NAMES[code]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">{t('계좌번호')}</label>
              <input type="text" value={accountNo} onChange={(e) => setAccountNo(e.target.value)} placeholder={t('계좌번호 입력')} className="w-full p-2 border rounded-lg bg-transparent" />
            </div>
            <div>
              <label className="block text-neutral-500 mb-1">{t('별칭(선택)')}</label>
              <input type="text" value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={t('예: 운영자금')} className="w-full p-2 border rounded-lg bg-transparent" />
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button type="submit" disabled={isConnecting} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl disabled:opacity-50">
              {isConnecting ? t('연결 중...') : t('은행 연결')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
