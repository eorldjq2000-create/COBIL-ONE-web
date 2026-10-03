"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useClientLedger } from '@/hooks/finance/useClientLedger';
import { useLedgerAllocations } from '@/hooks/finance/useLedgerAllocations';
import { LedgerSummaryTable } from './LedgerSummaryTable';
import { LedgerDetailTable } from './LedgerDetailTable';
import { LedgerAgingTable } from './LedgerAgingTable';
import { ManualLedgerModal } from './ManualLedgerModal';
import { AddCounterpartyModal } from './AddCounterpartyModal';
import { EditCounterpartyModal } from './EditCounterpartyModal';
import { AllocationSuggestModal } from './AllocationSuggestModal';
import { VoidAllocationModal } from './VoidAllocationModal';
import { Plus, PlusCircle, RefreshCw, BarChart2, BookOpen, Edit } from 'lucide-react';

export function LedgerTab() {
  const { t } = useLanguage();
  const {
    side, setSide, selectedClientId, selectClient,
    summaries, loadingSummaries, details, openingBalance,
    hasMore, loadingDetails, loadingMore, loadMoreDetails,
    counterparties, fetchCounterparties, createManualEntry,
    addCounterparty, refresh,
  } = useClientLedger();

  const {
    suggestions, applyingAllocations, voidingAllocation,
    fetchSuggestions, applyAllocations, voidAllocation,
  } = useLedgerAllocations();

  const [viewMode, setViewMode] = useState<'LEDGER' | 'AGING'>('LEDGER');
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [isAddCounterpartyOpen, setIsAddCounterpartyOpen] = useState(false);
  const [isEditCounterpartyOpen, setIsEditCounterpartyOpen] = useState(false);
  const [isSuggestModalOpen, setIsSuggestModalOpen] = useState(false);
  const [isVoidModalOpen, setIsVoidModalOpen] = useState(false);

  const selectedSummary = summaries.find(s => s.client_id === selectedClientId);
  const selectedName = selectedSummary?.name || '';

  const handleOpenSuggest = async () => {
    if (!selectedClientId) return;
    const res = await fetchSuggestions(side, selectedClientId);
    if (res) setIsSuggestModalOpen(true);
  };

  const handleConfirmSuggest = async () => {
    if (!suggestions || suggestions.pairs.length === 0) return;
    await applyAllocations(side, suggestions.pairs);
    setIsSuggestModalOpen(false);
    refresh();
  };

  const handleManualAllocate = async (dId: string, cId: string, amt: number) => {
    await applyAllocations(side, [{ debit_ref: dId, credit_ref: cId, amount: amt }]);
    refresh();
  };
  const handleVoidSubmit = async (allocId: string, reason: string) => {
    await voidAllocation(allocId, reason);
    refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border rounded-2xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSide('AR')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              side === 'AR' ? 'bg-blue-600 text-white shadow-sm' : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            {t('매출 채권 원장 (AR)')}
          </button>
          <button
            type="button"
            onClick={() => setSide('AP')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
              side === 'AP' ? 'bg-indigo-600 text-white shadow-sm' : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            {t('매입 채무 원장 (AP)')}
          </button>
          <div className="h-4 w-px bg-neutral-200 dark:bg-neutral-700 mx-1" />
          <button
            type="button"
            onClick={() => setViewMode('LEDGER')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
              viewMode === 'LEDGER' ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-500 hover:bg-neutral-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {t('원장 상세')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('AGING')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition ${
              viewMode === 'AGING' ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-500 hover:bg-neutral-100'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            {t('원장 기준 연령')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={refresh} className="p-2 text-neutral-500 hover:bg-neutral-100 rounded-xl" title={t('새로고침')}>
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => { fetchCounterparties(); setIsAddCounterpartyOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-xl"
          >
            <Plus className="w-4 h-4" />
            {t('거래처 등록')}
          </button>
          <button
            type="button"
            onClick={() => { fetchCounterparties(); setIsEditCounterpartyOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-xl"
          >
            <Edit className="w-4 h-4" />
            {t('거래처 수정')}
          </button>
          <button
            type="button"
            onClick={() => { fetchCounterparties(); setIsManualModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            {t('수기 등록')}
          </button>
        </div>
      </div>

      {viewMode === 'AGING' ? (
        <LedgerAgingTable side={side} onSelectClient={cid => { selectClient(cid); setViewMode('LEDGER'); }} />
      ) : (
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
            unappliedCredit={selectedSummary?.unappliedCredit || 0}
            items={details}
            loading={loadingDetails}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMoreDetails}
            onOpenSuggest={handleOpenSuggest}
            onOpenVoid={() => setIsVoidModalOpen(true)}
            onManualAllocate={handleManualAllocate}
          />
        </div>
      )}

      <ManualLedgerModal isOpen={isManualModalOpen} side={side} counterparties={counterparties} onClose={() => setIsManualModalOpen(false)} onSubmit={createManualEntry} />
      <AddCounterpartyModal isOpen={isAddCounterpartyOpen} onClose={() => setIsAddCounterpartyOpen(false)} onSubmit={addCounterparty} />
      <EditCounterpartyModal
        isOpen={isEditCounterpartyOpen}
        counterparty={counterparties.find(c => c.id === selectedClientId || c.client_name === selectedName) || null}
        counterparties={counterparties}
        onClose={() => setIsEditCounterpartyOpen(false)}
        onSuccess={() => { fetchCounterparties(); refresh(); }}
      />
      <AllocationSuggestModal
        isOpen={isSuggestModalOpen}
        onClose={() => setIsSuggestModalOpen(false)}
        suggestion={suggestions}
        onConfirm={handleConfirmSuggest}
        loading={applyingAllocations}
      />
      <VoidAllocationModal
        isOpen={isVoidModalOpen}
        onClose={() => setIsVoidModalOpen(false)}
        onSubmit={handleVoidSubmit}
        loading={voidingAllocation}
      />
    </div>
  );
}
