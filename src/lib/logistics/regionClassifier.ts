/**
 * COBIL-ONE Logistics - Address Region Classifier & Estimated Freight Calculator
 * Parses road name address into logistics zones and estimates shipping freight costs.
 */

export type LogisticsRegion = 'CAPITAL' | 'CHUNGCHEONG' | 'YEONGNAM' | 'HONAM' | 'JEJU_ISLAND';

export interface RegionClassificationResult {
  regionCode: LogisticsRegion;
  regionName: string;
  zipNo: string;
  estimatedDeliveryDays: number; // 예상 배송 소요일
  baseFreightFee: number; // 기본 예상 운임 (KRW)
  isIslandOrRemote: boolean; // 도서산간 지역 여부
}

export function classifyLogisticsRegion(roadAddr: string, zipNo: string): RegionClassificationResult {
  const cleanAddr = roadAddr.trim();
  const cleanZip = zipNo.trim();

  let regionCode: LogisticsRegion = 'CAPITAL';
  let regionName = '수도권 (서울/경기/인천)';
  let estimatedDeliveryDays = 1;
  let baseFreightFee = 3500;
  let isIslandOrRemote = false;

  if (cleanAddr.includes('제주') || cleanZip.startsWith('63')) {
    regionCode = 'JEJU_ISLAND';
    regionName = '제주/도서산간';
    estimatedDeliveryDays = 3;
    baseFreightFee = 7000;
    isIslandOrRemote = true;
  } else if (cleanAddr.includes('부산') || cleanAddr.includes('대구') || cleanAddr.includes('울산') || cleanAddr.includes('경상')) {
    regionCode = 'YEONGNAM';
    regionName = '영남권 (부산/대구/경남/경북)';
    estimatedDeliveryDays = 2;
    baseFreightFee = 4500;
  } else if (cleanAddr.includes('광주') || cleanAddr.includes('전라')) {
    regionCode = 'HONAM';
    regionName = '호남권 (광주/전남/전북)';
    estimatedDeliveryDays = 2;
    baseFreightFee = 4500;
  } else if (cleanAddr.includes('대전') || cleanAddr.includes('세종') || cleanAddr.includes('충청')) {
    regionCode = 'CHUNGCHEONG';
    regionName = '충청권 (대전/세종/충남/충북)';
    estimatedDeliveryDays = 1;
    baseFreightFee = 4000;
  }

  return {
    regionCode,
    regionName,
    zipNo: cleanZip,
    estimatedDeliveryDays,
    baseFreightFee,
    isIslandOrRemote,
  };
}
