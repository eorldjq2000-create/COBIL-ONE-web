'use client';

import { useState } from 'react';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useCollaborationV2 } from '@/components/collaboration/CollaborationV2Provider';
import type { RentalAssetRow, RentalItemRow, RentalPartyRow, RentalContractRow, RentalCreateInput } from './rentalV2Types';
import { rentalTransitions } from './rentalV2Types';

export function useRentalContracts() {
  const scope = useCollaborationV2();
  const context = { ...scope.context, enabled: scope.ready };
  const list = useV2List<RentalContractRow>('rental-contracts', { limit: 200 }, context);
  const assets = useV2List<RentalAssetRow>('rental-assets', { limit: 200 }, context);
  const items = useV2List<RentalItemRow>('items', { limit: 200 }, context);
  const parties = useV2List<RentalPartyRow>('parties', { limit: 200 }, context);
  const write = useV2Mutation('rental-contracts', scope.context);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const realtimeError = useV2Realtime(scope.ready ? scope.context.companyId : null, ['rental_contract', 'rental_asset'], list.refetch);
  const selected = list.data?.find(row => row.id === selectedId) ?? null;
  const create = async (input: RentalCreateInput) => {
    if (!scope.ready) throw new Error('MISSING_SCOPE');
    await write.mutate(input);
    await list.refetch();
  };
  const transition = async (to: string) => {
    if (!scope.ready || !selected || !rentalTransitions[selected.status]?.includes(to)) throw new Error('INVALID_TRANSITION');
    await write.mutate({ from: selected.status, to }, { id: selected.id, action: 'transition' });
    await list.refetch();
  };
  const update = async (input: Pick<RentalCreateInput, 'ends_on' | 'billing_cycle' | 'periodic_amount_krw' | 'billing_day'>) => {
    if (!scope.ready || !selected || selected.status !== 'DRAFT') throw new Error('NOT_EDITABLE');
    await write.mutate({ ...input, row_version: selected.row_version }, { id: selected.id, method: 'PATCH' });
    await list.refetch();
  };
  return {
    contracts: list.data ?? [], assets: assets.data ?? [], items: items.data ?? [], parties: parties.data ?? [],
    selected, setSelectedId, create, transition, update, loading: list.loading, saving: write.loading,
    error: scope.error || list.error || assets.error || items.error || parties.error || realtimeError, refetch: list.refetch,
  };
}
