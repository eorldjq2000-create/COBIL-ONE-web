import { describe, it, expect } from 'vitest';
import { applyProviderState } from './providerState';

describe('taxInvoice/providerState.f1 — TT-F1 발행 확인 증거 요구 시험', () => {
  it('UNKNOWN_REVIEW + {} -> UNKNOWN_REVIEW (ISSUED 아님)', () => {
    const res = applyProviderState({ issue_state: 'UNKNOWN_REVIEW' }, {});
    expect(res.nextDoc.issue_state).toBe('UNKNOWN_REVIEW');
    expect(res.nextDoc.issue_state).not.toBe('ISSUED');
  });

  it('UNKNOWN + { elapsedMinutes: 5 } -> ISSUED 아님 (상태 보존)', () => {
    const res = applyProviderState({ issue_state: 'UNKNOWN' }, { elapsedMinutes: 5 });
    expect(res.nextDoc.issue_state).toBe('UNKNOWN');
    expect(res.nextDoc.issue_state).not.toBe('ISSUED');
  });

  it('UNKNOWN + { found: true } -> ISSUED (명시적 발견 증거로 승격)', () => {
    const res = applyProviderState({ issue_state: 'UNKNOWN' }, { found: true });
    expect(res.nextDoc.issue_state).toBe('ISSUED');
  });

  it('UNKNOWN + { ntsConfirmNum: "20261010-41000000-12345678" } -> ISSUED (24자리 국세청 승인번호 증거)', () => {
    const ntsConfirmNum = '20261010-41000000-12345678';
    expect(ntsConfirmNum.length).toBe(26); // 24자리 숫자 + 2개 하이픈
    const res = applyProviderState({ issue_state: 'UNKNOWN' }, { ntsConfirmNum });
    expect(res.nextDoc.issue_state).toBe('ISSUED');
    expect(res.nextDoc.nts_confirm_no).toBe(ntsConfirmNum);

    // 24자리 하이픈 없는 형태도 동일하게 동작
    const resRaw24 = applyProviderState({ issue_state: 'UNKNOWN' }, { ntsConfirmNum: '202610104100000012345678' });
    expect(resRaw24.nextDoc.issue_state).toBe('ISSUED');
    expect(resRaw24.nextDoc.nts_confirm_no).toBe('202610104100000012345678');
  });

  it('{ found: true, notFound: true } -> 변화 0, flags.ignored = true (모순 입력 방어)', () => {
    const initialDoc = {
      issue_state: 'UNKNOWN_REVIEW',
      nts_status: 'WAITING',
      memo: 'keep-intact',
    };
    const res = applyProviderState(initialDoc, { found: true, notFound: true });
    expect(res.nextDoc).toEqual(initialDoc);
    expect(res.flags.ignored).toBe(true);
    expect(res.flags.shouldCreatePurchaseLedger).toBe(false);
    expect(res.flags.shouldPromptReissue).toBe(false);
    expect(res.flags.isConflict).toBe(false);
  });
});
