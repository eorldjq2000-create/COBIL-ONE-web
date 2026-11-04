"use client";

import React, { useState } from 'react';
import { Clapperboard, RotateCcw, AlertTriangle, Plus, ShieldCheck } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

interface Props {
  company_code: string;
  companyName: string;
  isDemoMode?: boolean;
  demoExpiresAt?: string | number | null;
  onRefresh?: () => void;
}

export default function DemoCompanyManagerCard({
  company_code,
  companyName,
  isDemoMode,
  demoExpiresAt,
  onRefresh,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [createdAccounts, setCreatedAccounts] = useState<any[] | null>(null);

  const isDemo = Boolean(isDemoMode || company_code.startsWith('DEMO-'));
  const numFmt = new Intl.NumberFormat('ko-KR');

  const formattedExpiry = demoExpiresAt
    ? new Date(demoExpiresAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
    : '무기한';

  const handleReset = async () => {
    if (!window.confirm(`${companyName} (${company_code}) 의 모든 데모 데이터를 초기화할까요?`)) return;
    setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/demo-companies/${encodeURIComponent(company_code)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('초기화 요청 실패');
      toast.success('데모 데이터가 성공적으로 초기화되었습니다.');
      onRefresh?.();
    } catch {
      toast.error('데모 데이터 초기화 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleExpire = async () => {
    if (!window.confirm(`${companyName} (${company_code}) 를 즉시 만료 처리할까요?`)) return;
    setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/demo-companies/${encodeURIComponent(company_code)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('만료 처리 실패');
      toast.success('데모 회사가 만료 처리되었습니다.');
      onRefresh?.();
    } catch {
      toast.error('만료 처리 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/demo-companies', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: newLabel || undefined }),
      });
      if (!res.ok) throw new Error('생성 요청 실패');
      const data = await res.json();
      toast.success(`신규 데모 회사(${data.company_code})가 생성되었습니다.`);
      setCreatedAccounts(data.accounts || []);
      setNewLabel('');
      onRefresh?.();
    } catch {
      toast.error('데모 회사 생성 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <Clapperboard className="w-5 h-5 text-amber-500" />
          <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200">데모 회사 관리기 (F12)</h3>
        </div>
        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${isDemo ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-neutral-100 text-neutral-600'}`}>
          {isDemo ? '데모 모드 활성' : '일반 회사'}
        </span>
      </div>

      {isDemo ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-xs bg-neutral-50 dark:bg-neutral-950 p-3 rounded-xl border border-neutral-200/50">
            <div><span className="text-neutral-500">회사 코드:</span> <span className="font-mono font-semibold">{company_code}</span></div>
            <div><span className="text-neutral-500">만료 일시:</span> <span className="font-mono">{formattedExpiry}</span></div>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={loading} onClick={handleReset} className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-xl bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-50 transition">
              <RotateCcw className="w-3.5 h-3.5" /> 데모 데이터 초기화
            </button>
            <button type="button" disabled={loading} onClick={handleExpire} className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 dark:bg-rose-950 dark:text-rose-300 disabled:opacity-50 transition">
              <AlertTriangle className="w-3.5 h-3.5" /> 즉시 만료
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500">현재 회사는 데모 회사가 아닙니다. 원클릭으로 새로운 영업 시연용 회사를 생성할 수 있습니다.</p>
          <div className="flex gap-2">
            <input type="text" placeholder="데모 회사명 (선택)" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} className="flex-1 text-xs px-3 py-2 border rounded-xl dark:bg-neutral-950 dark:border-neutral-800 outline-none" />
            <button type="button" disabled={loading} onClick={handleCreate} className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition">
              <Plus className="w-3.5 h-3.5" /> 원클릭 생성
            </button>
          </div>
        </div>
      )}

      {createdAccounts && (
        <div className="p-3 bg-neutral-50 dark:bg-neutral-950 rounded-xl border text-xs space-y-1.5">
          <div className="flex items-center gap-1 font-semibold text-emerald-600">
            <ShieldCheck className="w-4 h-4" /> 생성된 계정 ({numFmt.format(createdAccounts.length)}개)
          </div>
          {createdAccounts.map((acc, idx) => (
            <div key={idx} className="font-mono text-[11px] text-neutral-600 dark:text-neutral-400">
              {acc.role}: {acc.email} / PW: {acc.tempPassword || '***'}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
