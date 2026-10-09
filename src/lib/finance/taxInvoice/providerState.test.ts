import { describe, it, expect } from 'vitest';
import { applyProviderState } from './providerState';

describe('taxInvoice/providerState (시험 7: 상태 전이 및 플래그)', () => {
  it('SUCCESS 뒤 WAITING 또는 SENT 상태가 와도 무시 (되돌리지 않음)', () => {
    const successDoc = {
      nts_status: 'SUCCESS',
      nts_confirm_no: '20261010-41000000-11112222',
      issue_state: 'ISSUED',
    };
    const res = applyProviderState(successDoc, { ntsStatus: 'WAITING' });
    expect(res.flags.ignored).toBe(true);
    expect(res.nextDoc.nts_status).toBe('SUCCESS');
  });

  it('국세청 전송 FAILED 시 새로 발행 안내 플래그 활성화', () => {
    const doc = { nts_status: 'WAITING', issue_state: 'PENDING' };
    const res = applyProviderState(doc, { ntsStatus: 'FAILED' });
    expect(res.nextDoc.nts_status).toBe('FAILED');
    expect(res.flags.shouldPromptReissue).toBe(true);
  });

  it('역발행 ISSUED 시 매입 전표 생성 플래그 활성화 (D14)', () => {
    const reverseDoc = {
      issue_type: 'REVERSE',
      reverse_state: 'REQUESTED',
      ledger_deferred: true,
    };
    const res = applyProviderState(reverseDoc, { reverse: 'ISSUED' });
    expect(res.nextDoc.reverse_state).toBe('ISSUED');
    expect(res.flags.shouldCreatePurchaseLedger).toBe(true);
  });

  it('결과 불명(notFound) 처리 (D30): 30분 미만 UNKNOWN, 30분 경과 UNKNOWN_REVIEW', () => {
    const pendingDoc = { issue_state: 'PENDING' };

    // 10분 경과 notFound -> UNKNOWN (FAILED 금지)
    const res10m = applyProviderState(pendingDoc, { notFound: true, elapsedMinutes: 10 });
    expect(res10m.nextDoc.issue_state).toBe('UNKNOWN');
    expect(res10m.flags.shouldPromptReissue).toBe(false);

    // 35분 경과 notFound -> UNKNOWN_REVIEW (격리)
    const res35m = applyProviderState(pendingDoc, { notFound: true, elapsedMinutes: 35 });
    expect(res35m.nextDoc.issue_state).toBe('UNKNOWN_REVIEW');
    expect(res35m.flags.shouldPromptReissue).toBe(false);
  });

  it('명시적 미접수 증거(explicitRejection)가 있는 경우에만 FAILED 확정', () => {
    const pendingDoc = { issue_state: 'PENDING' };
    const res = applyProviderState(pendingDoc, { notFound: true, explicitRejection: true });
    expect(res.nextDoc.issue_state).toBe('FAILED');
    expect(res.flags.shouldPromptReissue).toBe(true);
  });

  it('승인번호 충돌(confirmConflict) 시 CONFIRM_CONFLICT 보존 (D36)', () => {
    const doc = { issue_state: 'PENDING' };
    const res = applyProviderState(doc, {
      ntsStatus: 'SUCCESS',
      ntsConfirmNum: '20261010-41000000-99998888',
      confirmConflict: true,
    });
    expect(res.nextDoc.reconcile_state).toBe('CONFIRM_CONFLICT');
    expect(res.flags.isConflict).toBe(true);
    expect(res.nextDoc.nts_status).toBe('SUCCESS');
  });
});
