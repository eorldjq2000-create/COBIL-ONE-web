// 화면용 순수 함수 — 상태 배지와 행별 가능한 작업(서버가 최종 판정, 여기선 버튼 노출만)
import { taxInvoiceDisplayState, type TaxInvoiceDisplayStateResult } from '../displayState';
import { REFRESHABLE_STATES } from './refreshPlan';

export const CANCELED_LABEL = '발행 취소';

/** displayState 에 발행취소(CANCELED)만 덧붙인다 — 취소분은 부가세 집계 제외 */
export function invoiceBadge(doc: Record<string, unknown> | null | undefined): TaxInvoiceDisplayStateResult {
  if (doc && doc.issue_state === 'CANCELED') {
    return { label: CANCELED_LABEL, tone: 'neutral', isLedgerCounted: false };
  }
  return taxInvoiceDisplayState(doc);
}

export interface InvoiceActionFlags {
  canIssue: boolean;
  canModify: boolean;
  canCancel: boolean;
  canRefresh: boolean;
}

export function invoiceActions(doc: Record<string, unknown>, providerReady: boolean): InvoiceActionFlags {
  const none = { canIssue: false, canModify: false, canCancel: false, canRefresh: false };
  if (!providerReady) return none;
  const type = typeof doc.type === 'string' && doc.type.trim() ? doc.type.trim() : '매출';
  if (type !== '매출') return none;
  const state = typeof doc.issue_state === 'string' ? doc.issue_state : undefined;
  const ntsStarted = doc.nts_status === 'SENT' || doc.nts_status === 'SUCCESS';
  return {
    canIssue: state === undefined || state === 'FAILED',
    canModify: state === 'ISSUED' && doc.issue_type !== 'MODIFY' && typeof doc.nts_confirm_no === 'string' && doc.nts_confirm_no.length > 0,
    canCancel: state === 'ISSUED' && !ntsStarted,
    canRefresh: state !== undefined && REFRESHABLE_STATES.includes(state),
  };
}
