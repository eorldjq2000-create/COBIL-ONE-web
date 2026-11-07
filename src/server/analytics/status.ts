import { isExcludedSalesStatus } from '@/lib/sales/salesAggregation';

/**
 * 취소·반려 수주 제외 규칙 대응표:
 * - 새 Postgres app.sales_order.status CHECK 제약 조건 값 (0001_init.sql:513):
 *   'DRAFT', 'APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED'
 * - 옛 Firestore 상태 (EXCLUDED_SALES_STATUSES: CANCELLED, CANCELED, REJECTED):
 *   - 'DRAFT' -> 'DRAFT' (유효, 포함)
 *   - 'APPROVED' -> 'APPROVED' (유효, 포함)
 *   - 'PARTIALLY_FULFILLED' -> 'PARTIALLY_FULFILLED' (유효, 포함)
 *   - 'FULFILLED' -> 'FULFILLED' (유효, 포함)
 *   - 'CANCELLED' -> 'CANCELLED' (제외 대상)
 *
 * 새 수주 상태 목록을 옛 isExcludedSalesStatus 순수 함수에 통과시켜 제외 목록을 동적으로 구성합니다.
 */
export const POSTGRES_SALES_ORDER_STATUSES = [
  'DRAFT',
  'APPROVED',
  'PARTIALLY_FULFILLED',
  'FULFILLED',
  'CANCELLED',
] as const;

export const NEW_TO_OLD_STATUS_MAP: Record<string, string> = {
  DRAFT: 'DRAFT',
  APPROVED: 'APPROVED',
  PARTIALLY_FULFILLED: 'PARTIALLY_FULFILLED',
  FULFILLED: 'FULFILLED',
  CANCELLED: 'CANCELLED',
};

export const EXCLUDED_SALES_ORDER_STATUSES: string[] = POSTGRES_SALES_ORDER_STATUSES.filter(
  (status) => {
    const oldStatus = NEW_TO_OLD_STATUS_MAP[status] ?? status;
    return isExcludedSalesStatus(oldStatus);
  }
);
