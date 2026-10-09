"use client";

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import ContractList from '@/components/sales/contracts/ContractList';
import ContractDetail from '@/components/sales/contracts/ContractDetail';
import type { ContractListItem } from '@/components/sales/contracts/contractScreens.logic';

function SalesContractsContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const lang = (params?.lang as string) || 'ko';

  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const contractId = searchParams.get('id');

  const [contracts, setContracts] = useState<ContractListItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchContracts = useCallback(async () => {
    if (!appUser?.company_code) return;
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch('/api/sales/contracts');
      const data = await res.json().catch(() => ({}));

      if (res.status === 403) {
        setError(t('contract.screen.error_forbidden'));
        return;
      }

      if (!res.ok) {
        setError(data.error || t('contract.screen.error_load'));
        return;
      }

      setContracts(data.contracts || []);
    } catch {
      setError(t('contract.screen.error_load'));
    } finally {
      setLoading(false);
    }
  }, [apiFetch, appUser?.company_code, t]);

  useEffect(() => {
    fetchContracts();
  }, [fetchContracts]);

  const handleSelectContract = (id: string) => {
    router.push(`/${lang}/orders/sales-contracts?id=${id}`);
  };

  const handleBackToList = () => {
    router.push(`/${lang}/orders/sales-contracts`);
    fetchContracts();
  };

  return (
    <main className="w-full max-w-[96%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {contractId ? (
        <ContractDetail
          contractId={contractId}
          lang={lang}
          canWrite={Boolean(appUser)}
          onBack={handleBackToList}
        />
      ) : (
        <ContractList
          contracts={contracts}
          loading={loading}
          error={error}
          lang={lang}
          onSelectContract={handleSelectContract}
          onRetry={fetchContracts}
        />
      )}
    </main>
  );
}

export default function SalesContractsPage() {
  return (
    <Suspense fallback={<div className="p-8 animate-pulse text-xs text-neutral-400">Loading...</div>}>
      <SalesContractsContent />
    </Suspense>
  );
}
