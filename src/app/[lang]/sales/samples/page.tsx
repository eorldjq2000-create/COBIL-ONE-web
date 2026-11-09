'use client';

import React, { useState, useEffect } from 'react';
import { Plus, Search, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2List } from '@/lib/v2/client';
import { SampleRequest, SampleStatus } from '@/lib/sales/samples/types';
import { summarizeSampleMetrics } from '@/lib/sales/samples/costs';
import SampleStatsCards from '@/components/samples/SampleStatsCards';
import SampleListTable from '@/components/samples/SampleListTable';
import SampleCreateModal from '@/components/samples/SampleCreateModal';
import SampleDetailModal from '@/components/samples/SampleDetailModal';

export default function SalesSamplesPage() {
  const { t } = useLanguage();
  const [samples, setSamples] = useState<SampleRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<SampleStatus | 'ALL'>('ALL');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedSample, setSelectedSample] = useState<SampleRequest | null>(null);

  const fetchSamples = async () => {
    setIsLoading(true);
    try {
      const res = await v2List<any>('sample-requests', { limit: 100 });
      const mapped = (res.rows || []).map((r: any) => ({
        id: r.id,
        sample_no: r.document_no || `SMP-${r.id.slice(0, 8)}`,
        client_name: r.party_name || '거래처',
        status: (r.status as SampleStatus) || 'PENDING',
        request_date: r.requested_on || '',
        items: [{ item_name: '샘플 품목', qty: Number(r.quantity ?? 1), unit_cost: 0 }],
      })) as unknown as SampleRequest[];
      setSamples(mapped);
    } catch {
      // safe fallback
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSamples();
  }, []);

  const filteredSamples = samples.filter((s) => {
    if (selectedStatus !== 'ALL' && s.status !== selectedStatus) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNo = s.sample_no?.toLowerCase().includes(q);
      const matchClient = s.client_name?.toLowerCase().includes(q);
      const matchOpp = s.opportunity_name?.toLowerCase().includes(q);
      const matchItem = s.items?.some((it) => it.item_name?.toLowerCase().includes(q));
      if (!matchNo && !matchClient && !matchOpp && !matchItem) return false;
    }
    return true;
  });

  const metrics = summarizeSampleMetrics(samples);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{t('샘플 관리')}</h1>
          <p className="text-xs text-neutral-500 mt-1">
            {t('영업 주문서 조회 및 진행 상태 확인')}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={fetchSamples}
            className="p-2 border rounded-lg border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
            title={t('새로고침')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            {t('샘플 요청')}
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <SampleStatsCards metrics={metrics} />

      {/* Search & Tabs Filter */}
      <div className="flex flex-col sm:flex-row justify-between gap-3">
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setSelectedStatus('ALL')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${selectedStatus === 'ALL' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('전체')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedStatus('REQUESTED')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${selectedStatus === 'REQUESTED' ? 'bg-white dark:bg-neutral-900 text-amber-600 shadow-sm' : 'text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('요청')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedStatus('SHIPPED')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${selectedStatus === 'SHIPPED' ? 'bg-white dark:bg-neutral-900 text-blue-600 shadow-sm' : 'text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('출고')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedStatus('RETURNED')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${selectedStatus === 'RETURNED' ? 'bg-white dark:bg-neutral-900 text-purple-600 shadow-sm' : 'text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('회수')}
          </button>
          <button
            type="button"
            onClick={() => setSelectedStatus('CLOSED')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${selectedStatus === 'CLOSED' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('종료')}
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder={t('검색')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg w-full sm:w-64"
          />
        </div>
      </div>

      {/* Table */}
      <SampleListTable
        samples={filteredSamples}
        onSelectSample={(sample) => setSelectedSample(sample)}
        isLoading={isLoading}
      />

      {/* Create Modal */}
      <SampleCreateModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={fetchSamples}
      />

      {/* Detail Modal */}
      <SampleDetailModal
        sample={selectedSample}
        isOpen={Boolean(selectedSample)}
        onClose={() => setSelectedSample(null)}
        onStatusChanged={fetchSamples}
      />
    </div>
  );
}
