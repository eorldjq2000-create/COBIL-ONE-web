/**
 * COBIL-ONE SCM Price Master Domain Types
 * 협력사별 품목 단가계약 및 최저가 추천 규격
 */

export interface VendorItemPriceContract {
  id?: string;
  item_id: string;
  item_name: string;
  vendor_id: string;
  vendor_name: string;
  contract_unit_price: number; // 계약 단가 (원)
  currency: 'KRW' | 'USD' | 'EUR' | 'JPY' | 'CNY';
  moq: number; // 최소 발주 수량
  lead_time_days: number; // 납기 리드타임 (일)
  valid_from: string; // YYYY-MM-DD
  valid_to: string; // YYYY-MM-DD
  is_active: boolean;
}

export interface BestVendorRecommendation {
  bestVendor: VendorItemPriceContract | null;
  validContracts: VendorItemPriceContract[];
  orderQuantity: number;
  totalEstimatedCost: number;
  savingsVsHighest: number; // 최고가 대비 절감액
  recommendationReason: string;
}
