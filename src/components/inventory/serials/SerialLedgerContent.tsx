"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import { SerialItem } from './types';
import { SerialFilters } from './SerialFilters';
import { SerialTable } from './SerialTable';
import { SerialDetailModal } from './SerialDetailModal';

export function SerialLedgerContent() {
  const { t } = useLanguage();
  const [serials, setSerials] = useState<SerialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedSerial, setSelectedSerial] = useState<SerialItem | null>(null);

  const loadSerials = useCallback(async (query: string, status: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (status && status !== 'ALL') params.set('status', status);

      const res = await apiFetch(`/api/inventory/serials?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSerials(data.serials || []);
      } else {
        toast.error(t('시리얼 목록을 불러오지 못했습니다.'));
      }
    } catch {
      toast.error(t('네트워크 오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSerials(searchQuery, statusFilter);
  }, [searchQuery, statusFilter, loadSerials]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            {t('시리얼 번호 관리')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t('회사 전체 품목의 시리얼 생애주기 및 출하·보증 현황을 실시간으로 추적합니다.')}
          </p>
        </div>
      </div>

      <SerialFilters
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        onRefresh={() => void loadSerials(searchQuery, statusFilter)}
        loading={loading}
      />

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
        <SerialTable
          serials={serials}
          loading={loading}
          onSelectSerial={setSelectedSerial}
        />
      </div>

      {selectedSerial && (
        <SerialDetailModal
          serial={selectedSerial}
          onClose={() => setSelectedSerial(null)}
        />
      )}
    </div>
  );
}
