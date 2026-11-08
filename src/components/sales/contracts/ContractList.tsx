"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import Link from 'next/link';
import { Search, FileText, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import {
  filterContracts,
  tabCounts,
  formatTemplate,
  type ContractListItem,
  type ContractTab,
} from './contractScreens.logic';

export interface ContractListProps {
  contracts: ContractListItem[];
  loading: boolean;
  error: string | null;
  lang: string;
  onSelectContract: (id: string) => void;
  onRetry: () => void;
}

export default function ContractList({
  contracts,
  loading,
  error,
  lang,
  onSelectContract,
  onRetry,
}: ContractListProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ContractTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [unsignedOnly, setUnsignedOnly] = useState<boolean>(false);

  const counts = tabCounts(contracts);
  const filtered = filterContracts(contracts, { tab: activeTab, query: searchQuery, unsignedOnly });
  if (activeTab === 'EXPIRING') filtered.sort((a, b) => a.days_left - b.days_left);

  const tabs: Array<{ key: ContractTab; label: string; badge?: number }> = [
    { key: 'all', label: t('contract.screen.tab_all'), badge: counts.all },
    { key: 'ACTIVE_RUNNING', label: t('contract.screen.tab_active'), badge: counts.ACTIVE_RUNNING },
    { key: 'EXPIRING', label: t('contract.screen.tab_expiring'), badge: counts.EXPIRING },
    { key: 'EXPIRED', label: t('contract.screen.tab_expired'), badge: counts.EXPIRED },
    { key: 'TERMINATED', label: t('contract.screen.tab_terminated'), badge: counts.TERMINATED },
  ];

  const renderBadge = (item: ContractListItem) => {
    const badgeStyles: Record<string, string> = {
      SCHEDULED: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400',
      ACTIVE_RUNNING: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
      EXPIRING: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
      EXPIRED: 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400',
      TERMINATED: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
    };
    let label = '';
    if (item.display_state === 'SCHEDULED') label = t('contract.screen.state.SCHEDULED');
    else if (item.display_state === 'ACTIVE_RUNNING') label = t('contract.screen.state.ACTIVE_RUNNING');
    else if (item.display_state === 'EXPIRING') label = t('contract.screen.state.EXPIRING');
    else if (item.display_state === 'EXPIRED') label = t('contract.screen.state.EXPIRED');
    else if (item.display_state === 'TERMINATED') label = t('contract.screen.state.TERMINATED');
    else label = item.status || t('준비 중');

    return (
      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeStyles[item.display_state] || 'bg-neutral-100 text-neutral-600'}`}>
        {label}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-600" />{t('contract.screen.title')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{t('contract.screen.subtitle')}</p>
        </div>
        <Link href={`/${lang}/orders/quotations`} className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 flex items-center gap-1">
          {t('contract.screen.link_create_from_quote')}<ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar border-b border-neutral-200 dark:border-neutral-800">
        {tabs.map((tab) => (
          <button key={tab.key} type="button" onClick={() => setActiveTab(tab.key)} className={`px-3 py-2 text-xs font-bold rounded-xl shrink-0 transition flex items-center gap-1.5 ${activeTab === tab.key ? 'bg-blue-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${activeTab === tab.key ? 'bg-white/20 text-white' : tab.key === 'EXPIRING' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300'}`}>{tab.badge}</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-neutral-400" />
          <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t('contract.screen.search_placeholder')} className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 outline-none" />
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-4">
          <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 cursor-pointer select-none">
            <input type="checkbox" checked={unsignedOnly} onChange={(e) => setUnsignedOnly(e.target.checked)} className="rounded border-neutral-300 text-blue-600 focus:ring-0" />
            {t('contract.screen.unsigned_only')}
          </label>
          <span className="text-xs text-neutral-400">{formatTemplate(t('contract.screen.result_count'), { count: filtered.length })}</span>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-14 bg-neutral-100 dark:bg-neutral-800 animate-pulse rounded-2xl" />)}</div>
      ) : error ? (
        <div className="p-8 text-center bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-3xl">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
          <p className="text-sm font-bold text-red-700 dark:text-red-300 mb-3">{error}</p>
          <button type="button" onClick={onRetry} className="px-4 py-2 text-xs font-bold bg-white dark:bg-neutral-900 border border-red-200 rounded-xl hover:bg-red-50 transition inline-flex items-center gap-1.5"><RefreshCw className="w-3.5 h-3.5" />{t('contract.screen.btn_retry')}</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl">
          <FileText className="w-10 h-10 text-neutral-300 dark:text-neutral-700 mx-auto mb-3" />
          <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-400 mb-4">{t('contract.screen.empty')}</p>
          <Link href={`/${lang}/orders/quotations`} className="px-5 py-2.5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition inline-block shadow-sm">{t('contract.screen.btn_goto_quotes')}</Link>
        </div>
      ) : (
        <>
          <div className="hidden md:block bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 font-bold">
                <tr>
                  <th className="py-3 px-4">{t('contract.screen.table_contract_no')}</th>
                  <th className="py-3 px-4">{t('contract.screen.table_client')}</th>
                  <th className="py-3 px-4">{t('contract.screen.table_period')}</th>
                  <th className="py-3 px-4">{t('contract.screen.table_days_left')}</th>
                  <th className="py-3 px-4">{t('contract.screen.table_signed')}</th>
                  <th className="py-3 px-4 text-right">{t('contract.screen.table_status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map((item) => (
                  <tr key={item.id} onClick={() => onSelectContract(item.id)} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 cursor-pointer transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-blue-600 dark:text-blue-400">{item.contract_no}</td>
                    <td className="py-3.5 px-4 font-semibold text-neutral-900 dark:text-neutral-100">{item.client?.name}</td>
                    <td className="py-3.5 px-4 font-mono text-neutral-600 dark:text-neutral-400">{item.valid_from} ~ {item.valid_to || t('미지정')}</td>
                    <td className="py-3.5 px-4 font-mono font-bold">
                      {item.days_left >= 0 ? (
                        <span className={item.display_state === 'EXPIRING' ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-700 dark:text-neutral-300'}>
                          {formatTemplate(t('contract.screen.days_format'), { days: item.days_left })}
                        </span>
                      ) : (
                        <span className="text-neutral-400 text-xs font-sans">{t('준비 중')}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {item.signed_on ? <span className="font-mono text-neutral-700 dark:text-neutral-300">{item.signed_on}</span> : <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-400">{t('준비 중')}</span>}
                    </td>
                    <td className="py-3.5 px-4 text-right">{renderBadge(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            {filtered.map((item) => (
              <div key={item.id} onClick={() => onSelectContract(item.id)} className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm cursor-pointer space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <span className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{item.client?.name}</span>
                  {renderBadge(item)}
                </div>
                <div className="font-mono text-xs text-blue-600 dark:text-blue-400">{item.contract_no}</div>
                <div className="text-xs text-neutral-500 font-mono">{item.valid_from} ~ {item.valid_to || t('미지정')}</div>
                <div className="flex justify-between items-center text-xs pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <span className="font-bold text-neutral-700 dark:text-neutral-300 font-mono">
                    {item.days_left >= 0 ? formatTemplate(t('contract.screen.days_format'), { days: item.days_left }) : t('준비 중')}
                  </span>
                  {item.signed_on ? <span className="font-mono text-neutral-600 dark:text-neutral-400">{item.signed_on}</span> : <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-400">{t('준비 중')}</span>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
