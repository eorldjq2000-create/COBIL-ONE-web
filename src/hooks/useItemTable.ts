'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import type { Item as BaseItem } from './item/types';
import { useWarehouseRows } from './warehouse/useWarehouseRows';
import type { PartyRow, ItemRow } from './warehouse/v2Types';
import { useLegacyItemTableState } from './warehouse/useLegacyItemTableState';

export interface Item extends BaseItem { lead_time_days?: number; moq?: number }
export type EditableItemField = 'quantity' | 'safety_stock' | 'max_stock' | 'expiration_date' | 'price' | 'target_client' | 'sku_code' | 'spec' | 'location' | 'lead_time_days' | 'moq';

export function useItemTable(_listId: string, _folderId: string) {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const state = useLegacyItemTableState();
  const master = useWarehouseRows<ItemRow>('items', 'item');
  const parties = useWarehouseRows<PartyRow>('parties', 'party');
  const pending = async (..._args: unknown[]) => { toast.info(t('기존 자재 일괄 편집은 준비 중입니다.')); };
  const handleAddNewItem = async (event: React.FormEvent) => { event.preventDefault(); await pending(); };
  // number 기반 기존 표에 numeric 문자열을 넣지 않는다. 창고 상세는 StockBalancesPanel을 사용한다.
  const items: Item[] = [];
  return {
    ...state, items, loading: master.loading || parties.loading,
    indexError: master.error || parties.error ? t('품목 조회에 실패했습니다.') : t('기존 자재 일괄 편집은 준비 중입니다.'),
    isSubmittingTx: false, isSubmittingOrder: false, sortedItems: items, paginatedItems: items,
    totalPages: 1, totalCount: 0, itemsPerPage: 50, company_code: appUser?.company_code,
    clients: (parties.data ?? []).map(row => ({ id: row.id, name: row.legal_name })),
    handleSaveEdit: pending, handleSaveQuantityAndUnit: pending, handleAddNewItem, handleDeleteItem: pending,
    handleMoveItems: pending, handleTransactionSubmit: pending, handleOrderSubmit: pending,
  };
}
