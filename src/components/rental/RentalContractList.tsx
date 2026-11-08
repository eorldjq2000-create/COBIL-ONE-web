'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { formatKrw, type RentalContractRow, type RentalAssetRow, type RentalItemRow, type RentalPartyRow } from './rentalV2Types';
import type { RentalContract } from '@/lib/rental/types';
import { formatCurrency } from './RentalNumberFormat';

type AnyContract = RentalContractRow | RentalContract;

interface Props {
  contracts: AnyContract[];
  assets?: RentalAssetRow[];
  items?: RentalItemRow[];
  parties?: RentalPartyRow[];
  loading?: boolean;
  onSelectContract: (contract: any) => void;
}

export function RentalContractList({ contracts, assets = [], items = [], parties = [], onSelectContract }: Props) {
  const { t } = useLanguage();
  const statusLabels = new Map([
    ["DRAFT", t("DRAFT")],
    ["ACTIVE", t("ACTIVE")],
    ["RETURN_REQUESTED", t("RETURN_REQUESTED")],
    ["RETURNED", t("RETURNED")],
    ["TERMINATED", t("TERMINATED")],
    ["SUSPENDED", t("SUSPENDED")],
    ["EXPIRED", t("EXPIRED")],
    ["CANCELLED", t("CANCELLED")],
  ]);
  return <ul className="space-y-3">{contracts.map(contract => {
    if ('monthly_fee' in contract) {
      const v1 = contract as RentalContract;
      const startShort = v1.start_date ? v1.start_date.slice(0, 7) : '';
      const endShort = v1.end_date ? v1.end_date.slice(0, 7) : '';
      const nextBillingShort = v1.next_billing_date ? v1.next_billing_date.slice(5) : '';
      return <li key={v1.id} className="border rounded-xl p-4">
        <button onClick={() => onSelectContract(v1)}>{v1.contract_no}</button>
        <p>{v1.asset_name} · {v1.client_name} · {formatCurrency(v1.monthly_fee)} · {startShort}~{endShort} · {nextBillingShort && `${t('다음 청구')} ${nextBillingShort}`}</p>
        <p>{statusLabels.get(v1.status) ?? t('상태 확인 필요')}</p>
      </li>;
    }
    const row = contract as RentalContractRow;
    const asset = assets.find(a => a.id === row.rental_asset_id);
    const item = items.find(i => i.id === asset?.item_id);
    const party = parties.find(p => p.id === row.party_id);
    return <li key={row.id} className="border rounded-xl p-4">
      <button onClick={() => onSelectContract(row)}>{row.contract_no}</button>
      <p>{asset?.asset_no ?? t('자산 확인 필요')} · {item?.name ?? t('품목 이름 확인 필요')} · {party?.legal_name ?? t('거래처 확인 필요')}</p>
      <p>{formatKrw(row.periodic_amount_krw) ?? t('금액 확인 필요')} · {row.starts_on} ~ {row.ends_on ?? t('종료일 미지정')}</p>
      <p>{statusLabels.get(row.status) ?? t('상태 확인 필요')} · {row.billing_cycle}</p>
    </li>;
  })}</ul>;
}
