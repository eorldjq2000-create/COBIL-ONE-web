/**
 * 출처: CODEF 공식 "API 명세서(카드_개인).xlsx" 기관별 개발현황(승인내역 API 페이지 https://developer.codef.io/products/card/common/p/approval 의 파라미터 상세보기 링크)
 * 0302 현대카드는 v1 제외
 */
export const SUPPORTED_CARD_ORGANIZATIONS = [
  '0301', // KB국민
  '0303', // 삼성
  '0304', // NH농협
  '0305', // BC
  '0306', // 신한
  '0307', // 씨티
  '0309', // 우리
  '0311', // 롯데
  '0313', // 하나
  '0315', // 전북
  '0316', // 광주
  '0320', // 수협
  '0321', // 제주
] as const;

export type SupportedCardOrganization = (typeof SUPPORTED_CARD_ORGANIZATIONS)[number];

export const CARD_ORGANIZATION_NAMES: Record<SupportedCardOrganization, string> = {
  '0301': 'KB국민',
  '0303': '삼성',
  '0304': 'NH농협',
  '0305': 'BC',
  '0306': '신한',
  '0307': '씨티',
  '0309': '우리',
  '0311': '롯데',
  '0313': '하나',
  '0315': '전북',
  '0316': '광주',
  '0320': '수협',
  '0321': '제주',
};
