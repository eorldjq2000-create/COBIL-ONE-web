import { ACCOUNT_CHART } from './finance/accountChart';

export interface AccountModel {
  id?: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  description?: string;
}

const CATEGORY_TO_TYPE: Record<string, 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'> = {
  '자산': 'ASSET',
  '부채': 'LIABILITY',
  '자본': 'EQUITY',
  '수익': 'REVENUE',
  '비용': 'EXPENSE',
};

const ACCOUNT_DESCRIPTIONS: Record<string, string> = {
  '101': '회사 보유 현금',
  '103': '은행 예금',
  '108': '상품을 외상으로 판매한 대금',
  '109': '매출채권 대손 예상액 차감',
  '110': '상거래로 받은 어음',
  '120': '일반적 상거래 이외의 미수 채권',
  '146': '판매를 목적으로 보유한 물품',
  '212': '업무용으로 사용하는 컴퓨터, 책상 등',
  '213': '유형자산 감가상각 누적 차감',
  '251': '상품을 외상으로 매입한 대금',
  '252': '상거래로 발행한 어음',
  '253': '상거래 이외의 거래에서 발생한 미지급 대금',
  '254': '원천징수세액 및 4대보험 예수금',
  '260': '1년 이내 상환 조건의 차입금',
  '295': '임직원 퇴직급여 충당 부채',
  '331': '회사의 납입 자본금',
  '401': '상품 판매 수익',
  '901': '예금 등에서 발생한 이자',
  '801': '임직원 급여',
  '806': '임직원 퇴직급여 비용',
  '811': '식대, 경조사비 등 임직원 복지 비용',
  '812': '출장비, 교통비',
  '813': '업무 관련 거래처 접대 및 교제비',
  '814': '전화, 인터넷 요금 등',
  '815': '전기요금, 가스요금, 수도요금',
  '817': '재산세, 자동차세, 공과금',
  '818': '유형자산 감가상각 비용',
  '819': '사무실, 창고 등 부동산 임차료',
  '820': '건물, 비품 등 수리 및 유지보수 비용',
  '822': '업무용 차량 유류비, 수리비, 보험료',
  '826': '도서 구입비, 신문구독료, 인쇄비',
  '830': '사무용품 등 소모품 구입비',
  '831': '지급수수료 및 금융/결제 수수료',
  '833': '광고 집행비 및 홍보물 제작비',
  '835': '회수 불능 채권의 대손상각 비용',
  '848': '기타 소액 영업비용',
  '907': '외환 거래 및 환평가 이익',
  '914': '유형자산 처분으로 발생한 이익',
  '952': '외환 거래 및 환평가 손실',
  '954': '유형자산 처분으로 발생한 손실',
};

export const DEFAULT_ACCOUNTS: AccountModel[] = ACCOUNT_CHART.map((acc) => ({
  code: acc.code,
  name: acc.name,
  type: CATEGORY_TO_TYPE[acc.category] || 'EXPENSE',
  description: ACCOUNT_DESCRIPTIONS[acc.code] || `${acc.name} 계정`,
}));
