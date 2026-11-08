export interface RentalAssetRow {
  id: string; asset_no: string; item_id: string; serial_id: string | null; status: string;
}
export interface RentalItemRow { id: string; sku: string; name: string }
export interface RentalPartyRow { id: string; legal_name: string; trade_name: string | null }
export interface RentalContractRow {
  id: string; contract_no: string; party_id: string; rental_asset_id: string; starts_on: string;
  ends_on: string | null; billing_cycle: string; periodic_amount_krw: string; billing_day: number | null;
  status: string; created_at: string; row_version: number;
}
export interface RentalCreateInput {
  contract_no: string; party_id: string; rental_asset_id: string; starts_on: string; ends_on: string | null;
  billing_cycle: string; periodic_amount_krw: string; billing_day: number | null;
}
export interface BillingRow {
  id: string; rental_contract_id: string; billing_date: string; amount_krw: string; idempotency_key: string; status: string;
}
export const rentalTransitions: Record<string, string[]> = {
  DRAFT: ['ACTIVE'], ACTIVE: ['SUSPENDED'], SUSPENDED: ['TERMINATED', 'EXPIRED'],
};
export function formatKrw(value: string): string | null {
  if (typeof value !== 'string' || !/^-?\d{1,18}$/.test(value)) return null;
  return BigInt(value).toLocaleString('ko-KR') + ' 원';
}
