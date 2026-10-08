/**
 * 영업 매출 및 미수금 집계 순수 함수
 * - 거래처: client_name ?? client (기본값: '기타')
 * - 금액: total_amount ?? amount (숫자 파싱, 유효하지 않으면 0)
 * - 취소/반려 상태: CANCELLED, CANCELED, REJECTED 제외
 * - type 필드 조건 제거 (두 생성 경로 모두 집계)
 */

export const EXCLUDED_SALES_STATUSES = new Set(['CANCELLED', 'CANCELED', 'REJECTED']);

export interface NormalizedSalesOrder {
  clientName: string;
  amount: number;
  isEligible: boolean;
  rawStatus: string | null;
  branch_uid?: string | null;
}

export function isExcludedSalesStatus(status?: string | null): boolean {
  if (!status) return false;
  return EXCLUDED_SALES_STATUSES.has(status.toUpperCase());
}

export function normalizeSalesOrder(order: any): NormalizedSalesOrder {
  const rawStatus = order?.status ? String(order.status) : null;
  const isEligible = !isExcludedSalesStatus(rawStatus);

  const rawClient = order?.client_name ?? order?.client;
  const clientName = typeof rawClient === 'string' && rawClient.trim().length > 0
    ? rawClient.trim()
    : '기타';

  const rawAmount = order?.total_amount ?? order?.amount;
  const parsed = Number(rawAmount);
  const amount = Number.isFinite(parsed) ? parsed : 0;

  const branch_uid = typeof order?.branch_uid === 'string'
    ? order.branch_uid.trim()
    : (order?.branch_uid === null ? null : undefined);

  return {
    clientName,
    amount,
    isEligible,
    rawStatus,
    branch_uid
  };
}
