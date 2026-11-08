'use client';

import { useState } from 'react';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';
import V2LoadState from '@/components/collaboration/V2LoadState';
import { RentalHeader, type RentalTab } from '@/components/rental/RentalHeader';
import { RentalContractList } from '@/components/rental/RentalContractList';
import { RentalContractModal } from '@/components/rental/RentalContractModal';
import { RentalDetailModal } from '@/components/rental/RentalDetailModal';
import { RentalBillingTab } from '@/components/rental/RentalBillingTab';
import { RentalAgingTab } from '@/components/rental/RentalAgingTab';
import { useRentalContracts } from '@/components/rental/useRentalContracts';

function RentalContent() {
  const state = useRentalContracts();
  const [tab, setTab] = useState<RentalTab>('RENTAL');
  const [createOpen, setCreateOpen] = useState(false);
  return <main className="max-w-7xl mx-auto p-6 space-y-4">
    <RentalHeader activeTab={tab} onTabChange={setTab} onOpenCreate={() => setCreateOpen(true)} />
    <V2LoadState loading={state.loading} error={state.error} retry={state.refetch} />
    {tab === 'RENTAL' && <RentalContractList contracts={state.contracts} assets={state.assets} parties={state.parties}
      items={state.items} loading={state.loading} onSelectContract={contract => state.setSelectedId(contract.id)} />}
    {tab === 'BILLING' && <RentalBillingTab contracts={state.contracts} />}
    {tab === 'AGING' && <RentalAgingTab />}
    <RentalContractModal key={String(createOpen)} isOpen={createOpen} assets={state.assets} parties={state.parties} items={state.items}
      onClose={() => setCreateOpen(false)} onSubmit={state.create} />
    <RentalDetailModal key={state.selected ? state.selected.id + ':' + state.selected.row_version : 'closed'}
      isOpen={Boolean(state.selected)} contract={state.selected} onClose={() => state.setSelectedId(null)}
      onTransition={state.transition} onUpdate={state.update} />
  </main>;
}
export function RentalClientPage() {
  return <CollaborationV2Provider><RentalContent /></CollaborationV2Provider>;
}
