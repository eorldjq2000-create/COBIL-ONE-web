'use client';

import React, { useState, useMemo } from 'react';
import { Plus, Search, AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { EdiPartner, lastTestLabel } from './ediPartner.logic';

interface EdiPartnerListProps {
  partners: EdiPartner[];
  isLoading: boolean;
  error?: string | null;
  canEdit: boolean;
  onSelect: (partnerId: string) => void;
  onOpenCreate: () => void;
  onRetry: () => void;
}

export default function EdiPartnerList({
  partners, isLoading, error, canEdit, onSelect, onOpenCreate, onRetry,
}: EdiPartnerListProps) {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');

  const getStatusText = (status: string) => {
    if (status === 'SETUP') return t('구축 중');
    if (status === 'TEST') return t('시험');
    if (status === 'LIVE') return t('운영');
    if (status === 'PAUSED') return t('일시 중지');
    return status;
  };

  const getFeeText = (state?: string) => {
    if (state === 'BILLED') return t('청구함');
    if (state === 'PAID') return t('입금 확인');
    return t('미청구');
  };

  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return partners;
    const term = searchTerm.toLowerCase();
    return partners.filter((p) =>
      (p.client_name || '').toLowerCase().includes(term) ||
      (p.client_id || '').toLowerCase().includes(term)
    );
  }, [partners, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
            {t('EDI 거래처')}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {t('거래처가 요구하는 발주·납품 통지 연동')}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={onOpenCreate}
            className="flex items-center gap-2 px-4 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            {t('거래처 추가')}
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={t('거래처 이름으로 검색')}
          className="w-full pl-9 pr-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white"
        />
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{t('목록을 불러오지 못했습니다')}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 min-h-[44px] text-xs font-semibold rounded-lg border border-red-300 dark:border-red-800 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            {t('다시 시도')}
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 bg-zinc-100 dark:bg-zinc-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-800/20 space-y-4">
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
            {t('아직 EDI 로 연결한 거래처가 없습니다. 거래처가 EDI 를 요구하면 여기서 등록하세요')}
          </p>
          {canEdit && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="px-4 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 text-white"
            >
              {t('거래처 추가')}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/80 text-xs font-semibold text-zinc-500 uppercase border-b border-zinc-200 dark:border-zinc-700">
                <tr>
                  <th className="px-4 py-3">{t('거래처')}</th>
                  <th className="px-4 py-3">{t('전송 방식')}</th>
                  <th className="px-4 py-3">{t('상태')}</th>
                  <th className="px-4 py-3">{t('구축비')}</th>
                  <th className="px-4 py-3">{t('마지막 연결 시험')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filtered.map((p) => (
                  <tr
                    key={p.partner_id}
                    onClick={() => onSelect(p.partner_id)}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer transition"
                  >
                    <td className="px-4 py-3.5 font-medium text-zinc-900 dark:text-white">
                      {p.client_name || p.client_id}
                    </td>
                    <td className="px-4 py-3.5 text-zinc-600 dark:text-zinc-300">
                      {p.transport === 'PORTAL' ? t('포털 양식') : p.transport}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {getStatusText(p.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-zinc-600 dark:text-zinc-300">
                      {getFeeText(p.setup_fee?.state)}
                    </td>
                    <td className="px-4 py-3.5 text-zinc-500 text-xs">
                      {lastTestLabel(p.last_test)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sm:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
            {filtered.map((p) => (
              <div
                key={p.partner_id}
                onClick={() => onSelect(p.partner_id)}
                className="p-4 space-y-2 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    {p.client_name || p.client_id}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {getStatusText(p.status)}
                  </span>
                </div>
                <div className="text-xs text-zinc-500 flex justify-between">
                  <span>{p.transport === 'PORTAL' ? t('포털 양식') : p.transport} · {getFeeText(p.setup_fee?.state)}</span>
                  <span>{lastTestLabel(p.last_test)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
