'use client';

import React, { useState } from 'react';
import { SyncStatus } from '@/lib/external-apis/apiProxy';
import { apiFetch } from '@/lib/apiClient';
import { toast } from 'sonner';

interface BusinessCheckInputProps {
  lang?: string;
  onVerified?: (status: { b_no: string; b_stt: string; valid: boolean }) => void;
  className?: string;
}

export function BusinessCheckInput({ lang = 'ko', onVerified, className = '' }: BusinessCheckInputProps) {
  const [bNo, setBNo] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    b_stt: string;
    valid: boolean;
    syncStatus: SyncStatus;
    message?: string;
  } | null>(null);

  const texts = {
    ko: {
      label: '사업자등록번호 검증',
      placeholder: '사업자번호 10자리 입력 (- 제외)',
      btn: '진위 확인',
      checking: '조회 중...',
      valid: '정상 사업자 (계속사업자)',
      invalid: '휴/폐업 또는 미등록 사업자',
      syncOk: '국세청 실시간 동기화',
      syncDelayed: '일시적 동기화 지연 (캐시데이터 사용)',
      mockActive: 'Mock 데이터 사용 중',
    },
    en: {
      label: 'Business Registration Check',
      placeholder: 'Enter 10-digit Reg. No',
      btn: 'Verify',
      checking: 'Verifying...',
      valid: 'Valid Active Business',
      invalid: 'Inactive / Suspended Business',
      syncOk: 'NTS Real-time Synced',
      syncDelayed: 'Delayed (Serving Cache)',
      mockActive: 'Serving Mock Data',
    },
  };

  const t = lang === 'en' ? texts.en : texts.ko;

  const handleVerify = async () => {
    const cleanNo = bNo.replace(/[^0-9]/g, '');
    if (cleanNo.length !== 10) {
      toast.error(lang === 'en' ? 'Please enter a 10-digit number.' : '10자리 사업자등록번호를 입력해주세요.');
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const res = await apiFetch('/api/external-apis/business-check', {
        method: 'POST',
        body: JSON.stringify({ b_no: cleanNo }),
      });

      const json = await res.json();
      if (json.success && json.data) {
        setResult({
          b_stt: json.data.b_stt,
          valid: json.data.valid,
          syncStatus: json.syncStatus,
          message: json.message,
        });

        if (onVerified) {
          onVerified({ b_no: cleanNo, b_stt: json.data.b_stt, valid: json.data.valid });
        }
      }
    } catch {
      setResult({
        b_stt: '미등록',
        valid: false,
        syncStatus: 'MOCK_ACTIVE',
        message: '네트워크 오리진 에러로 Mock Fallback 전환되었습니다.',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`space-y-2 p-4 border border-slate-700/50 rounded-xl bg-slate-900/60 backdrop-blur-md ${className}`}>
      <label htmlFor="businesscheckinput-input-101" className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">{t.label}</label>
      <div className="flex items-center gap-2">
        <input id="businesscheckinput-input-101"
          type="text"
          value={bNo}
          onChange={(e) => setBNo(e.target.value)}
          placeholder={t.placeholder}
          maxLength={12}
          className="flex-1 bg-slate-800/80 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
        />
        <button
          onClick={handleVerify}
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-sm rounded-lg shadow-sm transition-all"
        >
          {loading ? t.checking : t.btn}
        </button>
      </div>

      {result && (
        <div className="mt-3 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className={`font-semibold ${result.valid ? 'text-emerald-400' : 'text-rose-400'}`}>
              {result.valid ? `✓ ${t.valid}` : `✕ ${t.invalid} (${result.b_stt})`}
            </span>

            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                result.syncStatus === 'SYNCED'
                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60'
                  : result.syncStatus === 'DELAYED_FALLBACK'
                  ? 'bg-amber-950/80 text-amber-400 border border-amber-800/60'
                  : 'bg-indigo-950/80 text-indigo-400 border border-indigo-800/60'
              }`}
            >
              {result.syncStatus === 'SYNCED'
                ? t.syncOk
                : result.syncStatus === 'DELAYED_FALLBACK'
                ? t.syncDelayed
                : t.mockActive}
            </span>
          </div>

          {result.message && <p className="text-[11px] text-slate-400 italic">{result.message}</p>}
        </div>
      )}
    </div>
  );
}
