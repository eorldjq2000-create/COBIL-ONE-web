'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import type { RankType } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { useWarehouseScope } from '@/hooks/warehouse/useWarehouseScope';
import type { PartyRow, WarehouseRow } from '@/hooks/warehouse/v2Types';
import type { Client, WarehouseOption } from './types';

interface Params {
  company_code?: string | null; rank?: RankType | null; role?: string | null; branch?: string | null;
  allowedBranches?: string[] | null; currentViewBranchId?: string | null;
}
export function useClientsData(_params: Params) {
  const { t } = useLanguage();
  const { companyId } = useWarehouseScope();
  const parties = useWarehouseRows<PartyRow>('parties', 'party');
  const warehouseRows = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  useEffect(() => {
    if (parties.error || warehouseRows.error) toast.error(t('거래처 조회에 실패했습니다.'));
  }, [parties.error, warehouseRows.error, t]);
  const serverClients: Client[] = companyId ? (parties.data ?? []).map(row => ({
    id: row.id, client_name: row.legal_name,
    // 레거시 회사 코드는 전송하지 않는다. 실제 요청의 회사·지점은 v2 소속 범위가 결정한다.
    company_code: companyId,
  })) : [];
  const warehouses: WarehouseOption[] = (warehouseRows.data ?? []).map(row => ({ id: row.id, name: row.name }));
  return { serverClients, warehouses };
}
