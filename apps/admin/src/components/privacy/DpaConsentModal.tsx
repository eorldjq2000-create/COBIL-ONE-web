'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  getToken: () => Promise<string | undefined>;
}

interface DpaConsentData {
  company_code: string;
  company_name: string;
  business_number: string;
  dpa_agreed_at: string | null;
  dpa_version: string | null;
  master_uid: string | null;
}

export default function DpaConsentModal({ isOpen, onClose, getToken }: Props) {
  const [company_code, setCompanyCode] = useState('');
  const [data, setData] = useState<DpaConsentData | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = company_code.trim();
    if (!code) return toast.error('고객사 코드를 입력해주세요.');

    try {
      setLoading(true);
      setData(null);
      const token = await getToken();
      const res = await fetch(`/api/admin/companies/${code}/dpa-consent`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || '고객사 동의 이력을 찾을 수 없습니다.');
        return;
      }

      const json = await res.json();
      setData(json.consent);
    } catch {
      toast.error('조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-lg font-bold">DPA (처리위탁약정) 동의 이력 조회</h2>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">✕</button>
        </div>

        <div className="p-6 space-y-4 text-sm">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              placeholder="고객사 코드 입력 (예: COMP_001)"
              value={company_code}
              onChange={(e) => setCompanyCode(e.target.value)}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? '조회중...' : '조회'}
            </button>
          </form>

          {data && (
            <div className="bg-neutral-50 dark:bg-neutral-800/60 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-neutral-200 dark:border-neutral-700">
                <span className="font-bold text-base">{data.company_name}</span>
                <span className="font-mono text-xs text-neutral-500">{data.company_code}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-neutral-500">사업자등록번호:</span> <span className="font-mono">{data.business_number}</span></div>
                <div><span className="text-neutral-500">동의 약정 버전:</span> <span className="font-semibold">{data.dpa_version || '기록 없음'}</span></div>
                <div className="col-span-2">
                  <span className="text-neutral-500">동의 체결 일시 (KST):</span>{' '}
                  <span className="font-medium">
                    {data.dpa_agreed_at
                      ? new Date(data.dpa_agreed_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
                      : '동의 기록 없음'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-neutral-500">체결 마스터 UID:</span>{' '}
                  <span className="font-mono text-neutral-600 dark:text-neutral-400">{data.master_uid || '-'}</span>
                </div>
              </div>
              {data.dpa_agreed_at && (
                <div className="p-2.5 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-lg text-xs text-green-700 dark:text-green-300">
                  ✓ 약정 제14조에 따른 법적 동의 이력이 안전하게 보관되어 있습니다.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-neutral-50 dark:bg-neutral-800/50 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
