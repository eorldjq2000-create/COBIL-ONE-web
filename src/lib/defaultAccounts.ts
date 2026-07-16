export interface AccountModel {
  id?: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  description?: string;
}

export const DEFAULT_ACCOUNTS: AccountModel[] = [
  // ASSET (자산)
  { code: '101', name: '현금', type: 'ASSET', description: '회사 보유 현금' },
  { code: '102', name: '보통예금', type: 'ASSET', description: '은행 예금' },
  { code: '103', name: '외상매출금', type: 'ASSET', description: '상품을 외상으로 판매한 대금' },
  { code: '104', name: '받을어음', type: 'ASSET', description: '상거래로 받은 어음' },
  { code: '105', name: '상품', type: 'ASSET', description: '판매를 목적으로 보유한 물품' },
  { code: '106', name: '비품', type: 'ASSET', description: '업무용으로 사용하는 컴퓨터, 책상 등' },
  
  // LIABILITY (부채)
  { code: '201', name: '외상매입금', type: 'LIABILITY', description: '상품을 외상으로 매입한 대금' },
  { code: '202', name: '지급어음', type: 'LIABILITY', description: '상거래로 발행한 어음' },
  { code: '203', name: '단기차입금', type: 'LIABILITY', description: '1년 이내 상환 조건의 차입금' },
  { code: '204', name: '미지급금', type: 'LIABILITY', description: '상거래 이외의 거래에서 발생한 미지급 대금' },
  
  // EQUITY (자본)
  { code: '301', name: '자본금', type: 'EQUITY', description: '회사의 납입 자본금' },
  
  // REVENUE (수익)
  { code: '401', name: '상품매출', type: 'REVENUE', description: '상품 판매 수익' },
  { code: '402', name: '이자수익', type: 'REVENUE', description: '예금 등에서 발생한 이자' },
  
  // EXPENSE (비용)
  { code: '501', name: '급여', type: 'EXPENSE', description: '임직원 급여' },
  { code: '502', name: '복리후생비', type: 'EXPENSE', description: '식대, 경조사비 등 임직원 복지 비용' },
  { code: '503', name: '여비교통비', type: 'EXPENSE', description: '출장비, 교통비' },
  { code: '504', name: '통신비', type: 'EXPENSE', description: '전화, 인터넷 요금 등' },
  { code: '505', name: '소모품비', type: 'EXPENSE', description: '사무용품 등 소모품 구입비' },
];
