import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

/**
 * 현금성 자산 계정 코드 Set (현금, 보통예금, 당좌예금)
 */
export const CASH_ACCOUNT_CODES = new Set(
  ACCOUNT_CHART.filter((a) => a.name === '현금' || a.name === '보통예금' || a.name === '당좌예금').map((a) => a.code)
);
