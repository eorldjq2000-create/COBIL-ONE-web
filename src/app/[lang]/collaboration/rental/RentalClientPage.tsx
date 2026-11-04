'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { RentalHeader, type RentalTab } from '@/components/rental/RentalHeader';
import { RentalContractList } from '@/components/rental/RentalContractList';
import { RentalContractModal } from '@/components/rental/RentalContractModal';
import { RentalDetailModal } from '@/components/rental/RentalDetailModal';
import { RentalBillingTab } from '@/components/rental/RentalBillingTab';
import { RentalAgingTab } from '@/components/rental/RentalAgingTab';
import type { RentalContract, RentalBillingRecord, RentalHistoryItem, RentalStatus } from '@/lib/rental/types';

export function RentalClientPage() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<RentalTab>('RENTAL');
  const [contracts, setContracts] = useState<RentalContract[]>([]);
  const [billings, setBillings] = useState<RentalBillingRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedContract, setSelectedContract] = useState<RentalContract | null>(null);
  const [history, setHistory] = useState<RentalHistoryItem[]>([]);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const fetchContracts = useCallback(async (kind: 'RENTAL' | 'LEASE') => {
    setLoading(true);
    try {
      const res = await fetch(`/api/rental/contracts?kind=${kind}`);
      const data = await res.json();
      if (data.success) {
        setContracts(data.contracts || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchBillings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/rental/billings');
      const data = await res.json();
      if (data.success) {
        setBillings(data.billings || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'RENTAL') {
      fetchContracts('RENTAL');
    } else if (activeTab === 'LEASE') {
      fetchContracts('LEASE');
    } else if (activeTab === 'BILLING') {
      fetchBillings();
    }
  }, [activeTab, fetchContracts, fetchBillings]);

  const handleSelectContract = async (contract: RentalContract) => {
    setSelectedContract(contract);
    try {
      const res = await fetch(`/api/rental/contracts/${contract.id}?kind=${contract.kind}`);
      const data = await res.json();
      if (data.success) {
        setHistory(data.history || []);
      }
    } catch {
      setHistory([]);
    }
  };

  const handleCreateContract = async (formData: any) => {
    const res = await fetch('/api/rental/contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    const data = await res.json();
    if (data.success) {
      if (formData.kind === activeTab) {
        fetchContracts(formData.kind);
      }
    }
  };

  const handleTransition = async (newStatus: RentalStatus, note?: string) => {
    if (!selectedContract) return;
    const res = await fetch(`/api/rental/contracts/${selectedContract.id}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: selectedContract.kind,
        new_status: newStatus,
        note,
      }),
    });
    const data = await res.json();
    if (data.success) {
      setSelectedContract(data.contract);
      fetchContracts(selectedContract.kind);
      // refresh history
      const hRes = await fetch(`/api/rental/contracts/${selectedContract.id}?kind=${selectedContract.kind}`);
      const hData = await hRes.json();
      if (hData.success) setHistory(hData.history || []);
    }
  };

  const handleRunMonthlyBilling = async (month: string) => {
    if (contracts.length === 0) return;
    const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');
    for (const c of activeContracts) {
      try {
        await fetch('/api/rental/billings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contract_id: c.id,
            kind: c.kind,
            billing_month: month,
          }),
        });
      } catch {
        // continue
      }
    }
    fetchBillings();
  };

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      <RentalHeader
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenCreate={() => setIsCreateOpen(true)}
      />

      {(activeTab === 'RENTAL' || activeTab === 'LEASE') && (
        <RentalContractList
          contracts={contracts}
          loading={loading}
          onSelectContract={handleSelectContract}
        />
      )}

      {activeTab === 'BILLING' && (
        <RentalBillingTab
          billings={billings}
          loading={loading}
          onRunMonthlyBilling={handleRunMonthlyBilling}
        />
      )}

      {activeTab === 'AGING' && <RentalAgingTab />}

      <RentalContractModal
        isOpen={isCreateOpen}
        defaultKind={activeTab === 'LEASE' ? 'LEASE' : 'RENTAL'}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateContract}
      />

      <RentalDetailModal
        contract={selectedContract}
        history={history}
        isOpen={Boolean(selectedContract)}
        onClose={() => setSelectedContract(null)}
        onTransition={handleTransition}
      />
    </div>
  );
}
