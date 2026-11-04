import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { RentalContract, RentalStatus } from '@/lib/rental/types';
import { RentalStatusBadge } from './RentalStatusBadge';
import { formatCurrency } from './RentalNumberFormat';
import { Search } from 'lucide-react';

interface Props {
  contracts: RentalContract[];
  loading: boolean;
  onSelectContract: (contract: RentalContract) => void;
}

export function RentalContractList({ contracts, loading, onSelectContract }: Props) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const filtered = contracts.filter((c) => {
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchNo = c.contract_no?.toLowerCase().includes(q);
      const matchAsset = c.asset_name?.toLowerCase().includes(q);
      const matchClient = c.client_name?.toLowerCase().includes(q);
      return matchNo || matchAsset || matchClient;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('계약번호, 자산명, 거래처 검색')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-gray-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        >
          <option value="ALL">{t('전체 상태')}</option>
          <option value="DRAFT">{t('초안')}</option>
          <option value="ACTIVE">{t('운용중')}</option>
          <option value="RETURN_REQUESTED">{t('회수요청')}</option>
          <option value="RETURNED">{t('회수완료')}</option>
          <option value="TERMINATED">{t('해지')}</option>
        </select>
      </div>

      {loading ? (
        <div className="p-8 text-center text-sm text-gray-500">{t('데이터 로딩 중...')}</div>
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center text-sm text-gray-500 border border-dashed rounded-lg">
          {t('등록된 계약이 없습니다.')}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => {
            const nextBillingShort = item.next_billing_date ? item.next_billing_date.slice(5) : '-';
            const startShort = item.start_date ? item.start_date.slice(0, 7) : '';
            const endShort = item.end_date ? item.end_date.slice(0, 7) : '';

            return (
              <div
                key={item.id}
                onClick={() => onSelectContract(item)}
                className="p-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl hover:border-indigo-500 dark:hover:border-indigo-500 transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900 dark:text-white text-base">
                      {item.contract_no}
                    </span>
                    <RentalStatusBadge status={item.status} />
                  </div>
                  {/* WIREFRAME layout: RT-0003 정수기 ×5 · 한빛상사 · 월 150,000 원 · 2026-01~2027-12 · 다음 청구 11-25 */}
                  <div className="text-sm text-gray-600 dark:text-gray-300">
                    <span className="font-medium text-gray-800 dark:text-gray-200">{item.asset_name}</span>
                    <span className="mx-1.5 text-gray-400">·</span>
                    <span>{item.client_name}</span>
                    <span className="mx-1.5 text-gray-400">·</span>
                    <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                      {t('월')} {formatCurrency(item.monthly_fee)}
                    </span>
                    <span className="mx-1.5 text-gray-400">·</span>
                    <span>{startShort}~{endShort}</span>
                    <span className="mx-1.5 text-gray-400">·</span>
                    <span className="text-gray-500 dark:text-gray-400">
                      {t('다음 청구')} {nextBillingShort}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectContract(item);
                    }}
                    className="px-3 py-1.5 text-xs font-medium border border-gray-300 dark:border-neutral-700 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-200"
                  >
                    {t('상세보기')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
