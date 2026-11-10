"use client";

import React, { useState, useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { Plus, Warehouse, RefreshCw } from 'lucide-react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import type { SubcontractOrderStatus } from '@/lib/production/subcontract/types';
import { SubcontractOrderList, type SubcontractOrderSummary } from './SubcontractOrderList';
import { SubcontractTabs } from './SubcontractTabs';
import { SubcontractOrderCreateModal } from './SubcontractOrderCreateModal';
import { SubcontractOrderDetailModal } from './SubcontractOrderDetailModal';
import { SubcontractIssueModal } from './SubcontractIssueModal';
import { SubcontractReceiveModal } from './SubcontractReceiveModal';
import { SubcontractSettleModal } from './SubcontractSettleModal';
import { SubcontractBalanceModal } from './SubcontractBalanceModal';

interface SubcontractOrderRow {
  id: string;
  document_no: string;
  subcontractor_id: string;
  order_date: string;
  status: string;
  row_version?: number | string;
}

interface PartyRow {
  id: string;
  party_code?: string;
  legal_name?: string;
  trade_name?: string;
}

export function SubcontractDashboard() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code;

  const [activeTab, setActiveTab] = useState<'ALL' | SubcontractOrderStatus>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<SubcontractOrderSummary | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [isBalanceOpen, setIsBalanceOpen] = useState(false);

  const listParams = useMemo(() => (activeTab === 'ALL' ? {} : { filters: { status: activeTab } }), [activeTab]);
  const { data: orderData, loading, refetch } = useV2List<SubcontractOrderRow>('subcontract-orders', listParams);
  const { data: partyData } = useV2List<PartyRow>('parties');

  useV2Realtime(companyId, ['subcontract_order'], refetch);

  const orders: SubcontractOrderSummary[] = useMemo(() => {
    const partyMap = new Map((partyData || []).map((p: PartyRow) => [p.id, p.legal_name || p.party_code || p.id]));
    return (orderData || []).map((row: SubcontractOrderRow) => ({
      id: row.id,
      document_no: row.document_no || row.id,
      subcontractor_id: row.subcontractor_id,
      subcontractor_name: partyMap.get(row.subcontractor_id) || row.subcontractor_id,
      order_date: row.order_date,
      status: (row.status as SubcontractOrderStatus) || 'DRAFT',
      row_version: row.row_version ?? '1',
    }));
  }, [orderData, partyData]);

  const handleOrderCreatedOrUpdated = () => {
    refetch();
  };

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t('외주관리')}</h1>
          <p className="text-xs text-slate-500">{t('사급 자재 출고, 가공품 입고 및 외주비 정산 통합 관리')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={loading}
            aria-label={t('새로고침')}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsBalanceOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Warehouse className="h-4 w-4" />
            {t('외주처 잔여현황')}
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {t('외주 발주 등록')}
          </button>
        </div>
      </div>

      <SubcontractTabs activeTab={activeTab} onChangeTab={setActiveTab} />

      <SubcontractOrderList
        orders={orders}
        loading={loading}
        onSelectOrder={(order) => {
          setSelectedOrder(order);
          setIsDetailOpen(true);
        }}
      />

      <SubcontractOrderCreateModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={handleOrderCreatedOrUpdated}
      />

      <SubcontractOrderDetailModal
        isOpen={isDetailOpen}
        order={selectedOrder}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedOrder(null);
        }}
        onOpenIssue={() => setIsIssueOpen(true)}
        onOpenReceive={() => setIsReceiveOpen(true)}
        onOpenSettle={() => setIsSettleOpen(true)}
      />

      <SubcontractIssueModal
        isOpen={isIssueOpen}
        order={selectedOrder}
        onClose={() => setIsIssueOpen(false)}
        onSuccess={handleOrderCreatedOrUpdated}
      />

      <SubcontractReceiveModal
        isOpen={isReceiveOpen}
        order={selectedOrder}
        onClose={() => setIsReceiveOpen(false)}
        onSuccess={handleOrderCreatedOrUpdated}
      />

      <SubcontractSettleModal
        isOpen={isSettleOpen}
        order={selectedOrder}
        onClose={() => setIsSettleOpen(false)}
        onSuccess={handleOrderCreatedOrUpdated}
      />

      <SubcontractBalanceModal
        isOpen={isBalanceOpen}
        subcontractorId={null}
        subcontractorName={null}
        onClose={() => setIsBalanceOpen(false)}
      />
    </div>
  );
}
