'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useV2List } from '@/hooks/v2/useV2List';
import type { PartyRow, ItemRow } from './v2QuotationModel';

export function useQuotationCatalog() {
  const { appUser, currentViewBranchId } = useAuth();
  const context = {
    companyId: appUser?.company_code ? appUser.company_code : undefined,
    branchId: currentViewBranchId,
    enabled: Boolean(appUser?.company_code),
  };
  const parties = useV2List<PartyRow>('parties', { limit: 200 }, context);
  const items = useV2List<ItemRow>('items', { limit: 200 }, context);
  return { context, parties, items };
}
