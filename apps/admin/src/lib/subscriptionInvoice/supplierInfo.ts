export interface SupplierInfo {
  corp_num: string;
  corp_name: string;
  ceo_name: string;
  addr: string;
  email: string;
}

/**
 * 코빌 공급자 사업자 기본 정보 (ADM-F13 SPEC open 결정 사항)
 * businessInfo.ts 기준 공급자 정보 상수화
 */
export const COBIL_SUPPLIER_INFO: SupplierInfo = {
  corp_num: '1432902140',
  corp_name: '코빌(COBIL)',
  ceo_name: '정지우',
  addr: '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)',
  email: 'eorldjq2000@gmail.com',
};
