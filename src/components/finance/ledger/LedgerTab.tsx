"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useClientLedger } from '@/hooks/finance/useClientLedger';
import { LedgerSummaryTable } from './LedgerSummaryTable';
import { LedgerDetailTable } from './LedgerDetailTable';
import { ManualLedgerModal } from './ManualLedgerModal';
import { AddCounterpartyModal } from './AddCounterpartyModal';
import { Plus, PlusCircle, RefreshCw } from 'lucide-react';

export function LedgerTab() {
  const { t } = useLanguage();
  const {
    side, setSide, selectedClientId, selectClient,
    summaries, loadingSummaries, details, openingBalance,
    hasMore, loadingDetails, loadingMore, loadMoreDetails,
    counterparties, fetchCounterparties, createManualEntry,
    addCounterparty, refresh,
  } = useClientLedger();

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [isAddCounterpartyOpen, setIsAddCounterpartyOpen] = useState(false);

  const selectedSummary = summaries.find(s => s.client_id === selectedClientId);
  const selectedName = selectedSummary?.name || '';

  const handleOpenManual = () => {
    fetchCounterparties();
    setIsManualModalOpen(true);
  };

  const handleOpenAddCounterparty = () => {
    setIsAddCounterpartyOpen(true);
  };

  return (
    <div className="space-y-6">
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4
          bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800
          rounded-2xl p-4 shadow-sm`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSide('AR')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              side === 'AR'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {t('매출 채권 원장 (AR)')}
          </button>
          <button
            type="button"
            onClick={() => setSide('AP')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              side === 'AP'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {t('매입 채무 원장 (AP)')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition"
            title={t('새로고침')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleOpenAddCounterparty}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold
              text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800
              hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl transition`}
          >
            <Plus className="w-4 h-4" />
            {t('거래처 등록')}
          </button>
          <button
            type="button"
            onClick={handleOpenManual}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold
              text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition`}
          >
            <PlusCircle className="w-4 h-4" />
            {t('수기 등록')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LedgerSummaryTable
          summaries={summaries}
          selectedClientId={selectedClientId}
          loading={loadingSummaries}
          onSelectClient={selectClient}
        />
        <LedgerDetailTable
          clientName={selectedName}
          openingBalance={openingBalance}
          items={details}
          loading={loadingDetails}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={loadMoreDetails}
        />
      </div>

      <ManualLedgerModal
        isOpen={isManualModalOpen}
        side={side}
        counterparties={counterparties}
        onClose={() => setIsManualModalOpen(false)}
        onSubmit={createManualEntry}
      />

      <AddCounterpartyModal
        isOpen={isAddCounterpartyOpen}
        onClose={() => setIsAddCounterpartyOpen(false)}
        onSubmit={addCounterparty}
      />
    </div>
  );
}
