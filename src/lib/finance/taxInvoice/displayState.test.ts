import { describe, it, expect } from 'vitest';
import { taxInvoiceDisplayState } from './displayState';

describe('taxInvoice/displayState (시험 2: T12 화면 상태 표시 및 옛 문서 회귀 0)', () => {
  it('1. provider_env in [mock, test] -> "시험 발행" (장부 제외)', () => {
    const mockDoc = { provider_env: 'mock', status: 'SUCCESS' };
    const resMock = taxInvoiceDisplayState(mockDoc);
    expect(resMock.label).toBe('시험 발행');
    expect(resMock.isLedgerCounted).toBe(false);

    const testDoc = { provider_env: 'test', nts_status: 'SUCCESS' };
    const resTest = taxInvoiceDisplayState(testDoc);
    expect(resTest.label).toBe('시험 발행');
    expect(resTest.isLedgerCounted).toBe(false);
  });

  it('2. nts_status SUCCESS -> "국세청 전송 완료 {승인번호 앞 8자리}" 또는 기본 문구', () => {
    const docWithConfirmNo = {
      provider_env: 'live',
      nts_status: 'SUCCESS',
      nts_confirm_no: '20261009-41000000-12345678',
    };
    const res1 = taxInvoiceDisplayState(docWithConfirmNo);
    expect(res1.label).toBe('국세청 전송 완료 20261009');
    expect(res1.tone).toBe('success');
    expect(res1.isLedgerCounted).toBe(true);

    const docNoConfirm = {
      provider_env: 'live',
      nts_status: 'SUCCESS',
    };
    const res2 = taxInvoiceDisplayState(docNoConfirm);
    expect(res2.label).toBe('국세청 전송 완료');
  });

  it('3. EXTERNAL -> "발행 완료(수기 확인)"', () => {
    const doc = { nts_status: 'EXTERNAL', nts_confirm_no: '202610094100000012345678' };
    const res = taxInvoiceDisplayState(doc);
    expect(res.label).toBe('발행 완료(수기 확인)');
    expect(res.tone).toBe('success');
    expect(res.isLedgerCounted).toBe(true);
  });

  it('4. WAITING / SENT -> "국세청 전송 대기"', () => {
    expect(taxInvoiceDisplayState({ nts_status: 'WAITING' }).label).toBe('국세청 전송 대기');
    expect(taxInvoiceDisplayState({ nts_status: 'SENT' }).label).toBe('국세청 전송 대기');
  });

  it('5. nts_status FAILED -> "국세청 전송 실패"', () => {
    const res = taxInvoiceDisplayState({ nts_status: 'FAILED' });
    expect(res.label).toBe('국세청 전송 실패');
    expect(res.tone).toBe('danger');
  });

  it('6. issue_state PENDING / UNKNOWN -> "발행 확인 중"', () => {
    expect(taxInvoiceDisplayState({ issue_state: 'PENDING' }).label).toBe('발행 확인 중');
    expect(taxInvoiceDisplayState({ issue_state: 'UNKNOWN' }).label).toBe('발행 확인 중');
  });

  it('7. UNKNOWN_REVIEW -> "발행 확인 필요(자동 확인 실패 — 관리자 확인)"', () => {
    const res = taxInvoiceDisplayState({ issue_state: 'UNKNOWN_REVIEW' });
    expect(res.label).toBe('발행 확인 필요(자동 확인 실패 — 관리자 확인)');
    expect(res.tone).toBe('danger');
  });

  it('8. reconcile_state CONFIRM_CONFLICT -> "승인번호 충돌 — 대사 필요"', () => {
    const res = taxInvoiceDisplayState({ reconcile_state: 'CONFIRM_CONFLICT' });
    expect(res.label).toBe('승인번호 충돌 — 대사 필요');
    expect(res.tone).toBe('danger');
  });

  it('9. issue_state FAILED -> "발행 실패"', () => {
    const res = taxInvoiceDisplayState({ issue_state: 'FAILED' });
    expect(res.label).toBe('발행 실패');
    expect(res.tone).toBe('danger');
    expect(res.isLedgerCounted).toBe(false);
  });

  it('10. 역발행 상태: REQUESTED -> "공급자 발행 대기", REFUSED/CANCELED -> "역발행 거부·취소"(장부 제외)', () => {
    const req = taxInvoiceDisplayState({ reverse_state: 'REQUESTED' });
    expect(req.label).toBe('공급자 발행 대기');
    expect(req.isLedgerCounted).toBe(false);

    const ref = taxInvoiceDisplayState({ reverse_state: 'REFUSED' });
    expect(ref.label).toBe('역발행 거부·취소');
    expect(ref.isLedgerCounted).toBe(false);

    const can = taxInvoiceDisplayState({ reverse_state: 'CANCELED' });
    expect(can.label).toBe('역발행 거부·취소');
    expect(can.isLedgerCounted).toBe(false);
  });

  it('11. 옛 문서 (새 필드 없는 기존 문서) 회귀 0 보장', () => {
    // F12: 기존 대장 등록 건
    const pendingOld = { status: 'ISSUE_PENDING', date: '2026-08-01' };
    const resPending = taxInvoiceDisplayState(pendingOld);
    expect(resPending.label).toBe('국세청 미전송(내부 기록)');
    expect(resPending.tone).toBe('warning');
    expect(resPending.isLedgerCounted).toBe(true);

    // F13: 업로드 대체 경로로 완료된 건
    const successOld = { status: 'SUCCESS', date: '2026-08-01' };
    const resSuccess = taxInvoiceDisplayState(successOld);
    expect(resSuccess.label).toBe('완료');
    expect(resSuccess.tone).toBe('success');
    expect(resSuccess.isLedgerCounted).toBe(true);
  });
});
