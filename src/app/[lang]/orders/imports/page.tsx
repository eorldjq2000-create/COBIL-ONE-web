'use client';

import React, { useState } from 'react';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import { useLanguage } from '@/contexts/LanguageContext';
import { useImportShipments } from '@/components/trade/imports/useImportShipments';
import ImportShipmentList from '@/components/trade/imports/ImportShipmentList';
import ImportDetailView from '@/components/trade/imports/ImportDetailView';
import ImportCreateModal from '@/components/trade/imports/ImportCreateModal';
import TradeV2Provider from '@/components/trade/TradeV2Provider';

function ImportsContent() {
  const { t } = useLanguage();
  const [createOpen, setCreateOpen] = useState(false);

  const {
    list,
    loading,
    statusFilter,
    setStatusFilter,
    keyword,
    setKeyword,
    selectedShipment,
    setSelectedId,
    reload,
    updateLocalShipment,
  } = useImportShipments();

  return (
    <div className="container mx-auto px-4 py-6 max-w-7xl">
      {selectedShipment ? (
        <ImportDetailView
          t={t}
          shipment={selectedShipment}
          onBack={() => setSelectedId(null)}
          onUpdate={updateLocalShipment}
        />
      ) : (
        <ImportShipmentList
          t={t}
          list={list}
          loading={loading}
          statusFilter={statusFilter}
          onStatusFilter={setStatusFilter}
          keyword={keyword}
          onKeyword={setKeyword}
          onSelectShipment={setSelectedId}
          onOpenCreate={() => setCreateOpen(true)}
        />
      )}

      {createOpen && (
        <ImportCreateModal
          t={t}
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={(newShipment) => {
            reload();
            setSelectedId(newShipment.id);
          }}
        />
      )}
    </div>
  );
}

export default function ImportsPage() {
  return (
    <SubscriptionGuard feature="trade">
      <TradeV2Provider>
        <ImportsContent />
      </TradeV2Provider>
    </SubscriptionGuard>
  );
}
