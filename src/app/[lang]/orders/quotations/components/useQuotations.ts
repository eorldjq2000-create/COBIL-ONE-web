'use client';

import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useQuotationCatalog } from '../../estimates/components/useQuotationCatalog';
import type { PartyRow, ItemRow, QuotationRow } from '../../estimates/components/v2QuotationModel';

export type QuotationClient = PartyRow;
export type QuotationMasterItem = ItemRow;

export function useQuotations() {
  const { context, parties, items } = useQuotationCatalog();
  const list = useV2List<QuotationRow>('sales-quotations', { limit: 200 }, context);
  useV2Realtime(context.companyId, ['sales_quotation', 'sales_quotation_line'], list.refetch);
  return {
    quotations: list.data ?? [], clients: parties.data ?? [], masterItems: items.data ?? [],
    loading: list.loading || parties.loading || items.loading,
    error: list.error ?? parties.error ?? items.error,
    fetchQuotations: list.refetch,
  };
}
