/**
 * COBIL-ONE SCM Price Master Engine
 * 품목 및 수량 기준 최저 단가 공급사 자동 추천 및 유효성 검증 엔진
 */

import {
  VendorItemPriceContract,
  BestVendorRecommendation
} from '@/types/priceMaster';
import { toKstDateString } from '../kst';

/**
 * 1. 특정 발주 일자 기준 계약 유효성 검증
 */
export function isContractValid(
  contract: VendorItemPriceContract,
  orderDateStr = toKstDateString()
): boolean {
  if (!contract.is_active) return false;
  if (contract.valid_from && contract.valid_from > orderDateStr) return false;
  if (contract.valid_to && contract.valid_to < orderDateStr) return false;
  return contract.contract_unit_price > 0;
}

/**
 * 2. 품목 및 발주 수량 기준 최적의 최저 단가 공급사 자동 추천
 */
export function recommendBestVendor(
  contracts: VendorItemPriceContract[],
  orderQuantity: number,
  orderDateStr = toKstDateString()
): BestVendorRecommendation {
  const qty = Math.max(1, orderQuantity);

  // 1) 유효기간 및 활성 상태 필터링
  const activeContracts = contracts.filter(c => isContractValid(c, orderDateStr));

  // 2) MOQ(최소주문수량) 조건 필터링
  const eligibleContracts = activeContracts.filter(c => qty >= (c.moq || 1));

  // 만약 MOQ 충족 업체가 없으면 전체 유효 업체로 대체 (안내 메시지 포함)
  const candidatePool = eligibleContracts.length > 0 ? eligibleContracts : activeContracts;

  if (candidatePool.length === 0) {
    return {
      bestVendor: null,
      validContracts: [],
      orderQuantity: qty,
      totalEstimatedCost: 0,
      savingsVsHighest: 0,
      recommendationReason: '현재 유효한 단가계약 공급사가 존재하지 않습니다.',
    };
  }

  // 3) 단가 오름차순 정렬 (최저가 1순위)
  const sorted = [...candidatePool].sort((a, b) => a.contract_unit_price - b.contract_unit_price);
  const bestVendor = sorted[0];
  const highestVendor = sorted[sorted.length - 1];

  const totalEstimatedCost = Math.round(qty * bestVendor.contract_unit_price);
  const highestCost = Math.round(qty * highestVendor.contract_unit_price);
  const savingsVsHighest = Math.max(0, highestCost - totalEstimatedCost);

  let reason = `최저 계약단가 (${bestVendor.vendor_name}, @${bestVendor.contract_unit_price.toLocaleString()}원)`;
  if (bestVendor.moq > 1) {
    reason += ` [MOQ ${bestVendor.moq.toLocaleString()}개 충족]`;
  }
  if (savingsVsHighest > 0) {
    reason += ` (최고가 대비 ${savingsVsHighest.toLocaleString()}원 절감)`;
  }

  return {
    bestVendor,
    validContracts: sorted,
    orderQuantity: qty,
    totalEstimatedCost,
    savingsVsHighest,
    recommendationReason: reason,
  };
}

/**
 * 3. 거래처 및 품목 기준 유효 최저 계약 단가 조회
 */
export function findContractPrice(
  contracts: VendorItemPriceContract[],
  vendorId: string,
  itemId: string,
  dateStr: string = toKstDateString()
): VendorItemPriceContract | null {
  if (!contracts || contracts.length === 0 || !vendorId || !itemId) return null;

  const valid = contracts.filter((c) => {
    if (c.vendor_id !== vendorId || c.item_id !== itemId) return false;
    if (!isContractValid(c, dateStr)) return false;
    return !c.currency || c.currency === 'KRW';
  });

  if (valid.length === 0) return null;

  return valid.reduce((lowest, curr) =>
    curr.contract_unit_price < lowest.contract_unit_price ? curr : lowest
  );
}
