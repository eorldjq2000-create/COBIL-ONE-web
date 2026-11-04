/**
 * 출처: CODEF 공식 API 명세서 기관 코드 표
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

export const SUPPORTED_BANK_ORGANIZATIONS = [
  '0004', // KB국민
  '0088', // 신한
  '0020', // 우리
  '0081', // 하나
  '0003', // IBK기업
  '0011', // NH농협
  '0023', // SC제일
  '0027', // 한국씨티
  '0032', // 부산
  '0031', // 대구
  '0034', // 광주
  '0035', // 제주
  '0037', // 전북
  '0039', // 경남
  '0007', // 수협
  '0071', // 우체국
  '0090', // 카카오뱅크
  '0089', // 케이뱅크
  '0092', // 토스뱅크
] as const;

export type SupportedBankOrganization = (typeof SUPPORTED_BANK_ORGANIZATIONS)[number];

export const BANK_ORGANIZATION_NAMES: Record<SupportedBankOrganization, string> = {
  '0004': 'KB국민은행',
  '0088': '신한은행',
  '0020': '우리은행',
  '0081': '하나은행',
  '0003': 'IBK기업은행',
  '0011': 'NH농협은행',
  '0023': 'SC제일은행',
  '0027': '한국씨티은행',
  '0032': '부산은행',
  '0031': '대구은행',
  '0034': '광주은행',
  '0035': '제주은행',
  '0037': '전북은행',
  '0039': '경남은행',
  '0007': '수협은행',
  '0071': '우체국',
  '0090': '카카오뱅크',
  '0089': '케이뱅크',
  '0092': '토스뱅크',
};
