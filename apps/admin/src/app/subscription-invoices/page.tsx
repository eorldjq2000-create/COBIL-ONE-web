'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { SubscriptionInvoiceDoc, SubscriptionInvoiceStatus } from '@/lib/subscriptionInvoice/types';
import { InvoiceTable } from './InvoiceTable';
import { Receipt, RefreshCw, AlertTriangle, KeyRound, CheckCircle2, Clock } from 'lucide-react';
import { toast } from 'sonner';

const TABS: Array<{ label: string; value: SubscriptionInvoiceStatus | 'ALL' }> = [
  { label: '전체', value: 'ALL' },
  { label: '발행완료', value: 'ISSUED' },
  { label: '키 미설정 대기', value: 'PROVIDER_NOT_CONFIGURED' },
  { label: '사업자정보 누락', value: 'BLOCKED_NO_BIZINFO' },
  { label: '발행 실패', value: 'FAILED' },
  { label: '진행중', value: 'PENDING' },
];

export default function SubscriptionInvoicesPage() {
  const [invoices, setInvoices] = useState<SubscriptionInvoiceDoc[]>([]);
  const [activeTab, setActiveTab] = useState<SubscriptionInvoiceStatus | 'ALL'>('ALL');
  const [searchCode, setSearchCode] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeTab !== 'ALL') params.set('status', activeTab);
      if (searchCode.trim()) params.set('company_code', searchCode.trim());

      const res = await fetch(`/api/admin/subscription-invoices?${params.toString()}`);
      if (!res.ok) throw new Error('조회 실패');
      const data = await res.json();
      setInvoices(data.invoices || []);
    } catch {
      toast.error('세금계산서 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchCode]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const issuedCount = invoices.filter((i) => i.status === 'ISSUED').length;
  const unconfiguredCount = invoices.filter((i) => i.status === 'PROVIDER_NOT_CONFIGURED').length;
  const blockedCount = invoices.filter((i) => i.status === 'BLOCKED_NO_BIZINFO').length;
  const failedCount = invoices.filter((i) => i.status === 'FAILED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">구독료 세금계산서 관리</h1>
            <p className="text-sm text-neutral-500">코빌이 고객사에 발행하는 구독료 전자세금계산서를 관리합니다.</p>
          </div>
        </div>

        <button
          onClick={fetchInvoices}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 rounded-xl text-sm font-medium transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          새로고침
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
          <div>
            <div className="text-xs text-neutral-500">발행 완료</div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white">{issuedCount}건</div>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm flex items-center gap-3">
          <KeyRound className="w-8 h-8 text-indigo-500" />
          <div>
            <div className="text-xs text-neutral-500">키 미설정 대기</div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white">{unconfiguredCount}건</div>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm flex items-center gap-3">
          <AlertTriangle className="w-8 h-8 text-orange-500" />
          <div>
            <div className="text-xs text-neutral-500">사업자정보 누락</div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white">{blockedCount}건</div>
          </div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm flex items-center gap-3">
          <Clock className="w-8 h-8 text-rose-500" />
          <div>
            <div className="text-xs text-neutral-500">발행 실패</div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white">{failedCount}건</div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-neutral-100 dark:bg-neutral-800/60 p-1 rounded-xl">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                activeTab === tab.value
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="회사코드 검색"
          value={searchCode}
          onChange={(e) => setSearchCode(e.target.value)}
          className="w-full sm:w-48 px-3 py-1.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {loading ? (
        <div className="p-12 text-center text-neutral-500 font-medium bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          세금계산서 목록을 불러오는 중...
        </div>
      ) : (
        <InvoiceTable invoices={invoices} onRefresh={fetchInvoices} />
      )}
    </div>
  );
}
