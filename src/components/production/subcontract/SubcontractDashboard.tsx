"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Warehouse, RefreshCw } from 'lucide-react';
import type { SubcontractOrder, SubcontractOrderStatus } from '@/lib/production/subcontract/types';
import { SubcontractOrderList } from './SubcontractOrderList';
import { SubcontractTabs } from './SubcontractTabs';
import { SubcontractOrderCreateModal } from './SubcontractOrderCreateModal';
import { SubcontractOrderDetailModal } from './SubcontractOrderDetailModal';
import { SubcontractIssueModal } from './SubcontractIssueModal';
import { SubcontractReceiveModal } from './SubcontractReceiveModal';
import { SubcontractSettleModal } from './SubcontractSettleModal';
import { SubcontractBalanceModal } from './SubcontractBalanceModal';

export function SubcontractDashboard() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'ALL' | SubcontractOrderStatus>('ALL');
  const [orders, setOrders] = useState<SubcontractOrder[]>([]);
  const [loading, setLoading] = useState(true);

  // 모달 상태
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<SubcontractOrder | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  const [isReceiveOpen, setIsReceiveOpen] = useState(false);
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [isBalanceOpen, setIsBalanceOpen] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const url = activeTab === 'ALL'
        ? '/api/production/subcontract/orders'
        : `/api/production/subcontract/orders?status=${activeTab}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } catch {
      // 오류 처리
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleOrderCreatedOrUpdated = () => {
    fetchOrders();
    if (selectedOrder) {
      fetch(`/api/production/subcontract/orders/${selectedOrder.id}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.order) setSelectedOrder(d.order);
        })
        .catch(() => {});
    }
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
            onClick={() => setIsBalanceOpen(true)}
            className="flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Warehouse className="mr-1.5 h-3.5 w-3.5 text-blue-500" />
            {t('외주처 잔량 현황')}
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t('외주 발주')}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <SubcontractTabs activeTab={activeTab} onChangeTab={setActiveTab} />
        <button
          type="button"
          onClick={() => fetchOrders()}
          className="p-1.5 text-slate-400 hover:text-slate-600"
          title={t('새로고침')}
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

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
        onClose={() => setIsDetailOpen(false)}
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
        subcontractorId={selectedOrder?.subcontractor_id || 'sub-01'}
        subcontractorName={selectedOrder?.subcontractor_name || '대한도금'}
        onClose={() => setIsBalanceOpen(false)}
      />
    </div>
  );
}
