// 문서 기준 가정 — 키 발급 후 companylist 로 확인

import { CarrierCode } from './carriers';

export const SWEETTRACKER_CARRIER_CODES: Readonly<Record<string, string>> = Object.freeze({
  EPOST: '01',
  CJ: '04',
  HANJIN: '05',
  LOGEN: '06',
  LOTTE: '08',
});

/**
 * 우리 택배사 코드를 스윗트래커 t_code로 변환한다.
 * 표에 없는 택배사거나 값이 비어 있으면 null을 반환한다.
 */
export function getSweettrackerCarrierCode(
  carrierCode: CarrierCode | string | null | undefined
): string | null {
  if (!carrierCode || typeof carrierCode !== 'string') {
    return null;
  }
  const normalized = carrierCode.trim().toUpperCase();
  return SWEETTRACKER_CARRIER_CODES[normalized] ?? null;
}
