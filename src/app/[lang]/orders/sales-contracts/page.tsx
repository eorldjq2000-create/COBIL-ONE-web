"use client";

import React, { useMemo, Suspense } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import ContractList from '@/components/sales/contracts/ContractList';
import ContractDetail from '@/components/sales/contracts/ContractDetail';
import type { ContractListItem, SalesContractRow } from '@/components/sales/contracts/contractScreens.logic';
import type { PartyRow } from '../estimates/components/v2QuotationModel';

function SalesContractsContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const lang = (params?.lang as string) || 'ko';

  const { appUser, currentViewBranchId } = useAuth();
  const { t } = useLanguage();

  const contractId = searchParams.get('id');

  const context = useMemo(() => ({
    companyId: appUser?.company_code ? appUser.company_code : undefined,
    branchId: currentViewBranchId,
    enabled: Boolean(appUser?.company_code),
  }), [appUser?.company_code, currentViewBranchId]);

  const contractsQuery = useV2List<SalesContractRow>('sales-contracts', { limit: 200 }, context);
  const partiesQuery = useV2List<PartyRow>('parties', { limit: 200 }, context);

  useV2Realtime(context.companyId, ['sales_contract'], contractsQuery.refetch);

  const partiesMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of partiesQuery.data ?? []) {
      map.set(p.id, p.legal_name || p.trade_name || p.id);
    }
    return map;
  }, [partiesQuery.data]);

  const contracts: ContractListItem[] = useMemo(() => {
    return (contractsQuery.data ?? []).map((row) => ({
      id: row.id,
      contract_no: row.document_no,
      party_id: row.party_id,
      quotation_id: row.quotation_id ?? null,
      client: { name: partiesMap.get(row.party_id) ?? t('거래처 확인 필요') },
      valid_from: row.starts_on,
      valid_to: row.ends_on ?? '',
      status: row.status,
      signed_on: null,
      display_state: row.status,
      days_left: -1,
    }));
  }, [contractsQuery.data, partiesMap, t]);

  const handleSelectContract = (id: string) => {
    router.push(`/${lang}/orders/sales-contracts?id=${id}`);
  };

  const handleBackToList = () => {
    router.push(`/${lang}/orders/sales-contracts`);
    void contractsQuery.refetch();
  };

  const loading = contractsQuery.loading || partiesQuery.loading;
  const error = contractsQuery.error ? t('contract.screen.error_load') : null;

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
          onRetry={() => { void contractsQuery.refetch(); void partiesQuery.refetch(); }}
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
