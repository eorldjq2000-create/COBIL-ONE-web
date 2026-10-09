import { describe, it, expect } from 'vitest';
import { applyProviderState, ProviderStateInput } from './providerState';
import { taxIssueWindow } from './issueWindow';
import { taxInvoiceDisplayState } from './displayState';
import { toProviderInvoice } from './providerInvoice';
import { validateBizNo } from './validators';
import { NtsStatus, PartySnapshot, TaxInvoiceItem } from './schema';

describe('review2: opus 적대 검수 반영 시험 (attempt 2)', () => {
  describe('A. providerState 단조 상태 전이 보장', () => {
    it('1. ISSUED + notFound -> ISSUED (확정 상태 붙박기, 불명 응답 무시)', () => {
      const res = applyProviderState({ issue_state: 'ISSUED' }, { notFound: true, elapsedMinutes: 10 });
      expect(res.nextDoc.issue_state).toBe('ISSUED');
      expect(res.flags.ignored).toBe(true);
    });

    it('2. CANCELED + notFound -> CANCELED (취소 확정 상태 붙박기)', () => {
      const res = applyProviderState({ issue_state: 'CANCELED' }, { notFound: true });
      expect(res.nextDoc.issue_state).toBe('CANCELED');
      expect(res.flags.ignored).toBe(true);
    });

    it('3. UNKNOWN_REVIEW + notFound -> UNKNOWN_REVIEW (UNKNOWN으로 복귀 금지)', () => {
      const res = applyProviderState({ issue_state: 'UNKNOWN_REVIEW' }, { notFound: true, elapsedMinutes: 5 });
      expect(res.nextDoc.issue_state).toBe('UNKNOWN_REVIEW');
    });

    it('4. UNKNOWN_REVIEW + 발견 -> ISSUED (조회 발견 시 승격)', () => {
      const res1 = applyProviderState({ issue_state: 'UNKNOWN_REVIEW' }, { notFound: false, ntsStatus: 'WAITING' });
      expect(res1.nextDoc.issue_state).toBe('ISSUED');

      const res2 = applyProviderState({ issue_state: 'UNKNOWN_REVIEW' }, { ntsConfirmNum: '20261010-41000000-12345678' });
      expect(res2.nextDoc.issue_state).toBe('ISSUED');
    });

    it('5. UNKNOWN_REVIEW + 명시 거부 -> FAILED', () => {
      const res = applyProviderState({ issue_state: 'UNKNOWN_REVIEW' }, { notFound: true, explicitRejection: true });
      expect(res.nextDoc.issue_state).toBe('FAILED');
      expect(res.flags.shouldPromptReissue).toBe(true);
    });

    it('6. nts SUCCESS + FAILED 입력 -> SUCCESS (최종 결과 덮어쓰기 금지)', () => {
      const res = applyProviderState({ nts_status: 'SUCCESS' }, { ntsStatus: 'FAILED' });
      expect(res.nextDoc.nts_status).toBe('SUCCESS');
      expect(res.flags.ignored).toBe(true);
    });

    it('7. 무작위 입력 열 500개에서 ISSUED 가 UNKNOWN·FAILED 로 내려가는 일 0', () => {
      let downgradedCount = 0;
      const possibleNts: (NtsStatus | undefined)[] = ['WAITING', 'SENT', 'SUCCESS', 'FAILED', 'EXTERNAL', undefined];
      for (let i = 0; i < 500; i++) {
        const seed = (i * 9301 + 49297) % 233280;
        const input: ProviderStateInput = {
          notFound: seed % 2 === 0,
          elapsedMinutes: seed % 60,
          explicitRejection: seed % 5 === 0,
          confirmConflict: seed % 7 === 0,
          ntsStatus: possibleNts[seed % possibleNts.length],
        };
        const res = applyProviderState({ issue_state: 'ISSUED' }, input);
        const state = res.nextDoc.issue_state;
        if (state === 'UNKNOWN' || state === 'UNKNOWN_REVIEW' || state === 'FAILED') {
          downgradedCount++;
        }
      }
      expect(downgradedCount).toBe(0);
    });
  });

  describe('B. issueWindow 공휴일 인자 필수', () => {
    it('8. 공휴일 인자 없이 부르면 타입 오류', () => {
      // @ts-expect-error 공휴일 인자 필수 누락 시 타입 오류
      taxIssueWindow('2026-09-15', '2026-10-09');
    });

    it('9. taxIssueWindow(2024-01-15, 2024-02-13, [2024-02-12]) -> ON_TIME (대체공휴일 이월)', () => {
      // 2024-02-10(토) -> 02-11(일) -> 02-12(월, 대체공휴일) -> 02-13(화) 정상 기한
      const res = taxIssueWindow('2024-01-15', '2024-02-13', ['2024-02-12']);
      expect(res.state).toBe('ON_TIME');
      expect(res.deadline).toBe('2024-02-13');
    });
  });

  describe('C. displayState 옛 문서 회귀 0', () => {
    it('10. 옛 문서 status 없음 · " SUCCESS" · 기타 status 표시가 옛 값과 같음', () => {
      // status 없음 -> 옛 화면 빈 표시 (F12 빈칸 '', F13 '-', tone: success)
      const resNone = taxInvoiceDisplayState({});
      expect(resNone.label).toBe('');
      expect(resNone.tone).toBe('success');
      expect(resNone.isLedgerCounted).toBe(true);

      // ' SUCCESS' -> 앞뒤 공백 trim 후 SUCCESS 판정 ('완료', tone: success)
      const resSpace = taxInvoiceDisplayState({ status: ' SUCCESS ' });
      expect(resSpace.label).toBe('완료');
      expect(resSpace.tone).toBe('success');
      expect(resSpace.isLedgerCounted).toBe(true);

      // 기타 status -> 옛 색(emerald -> success) 유지 및 라벨 원문
      const resOther = taxInvoiceDisplayState({ status: 'CUSTOM_ST' });
      expect(resOther.label).toBe('CUSTOM_ST');
      expect(resOther.tone).toBe('success');
      expect(resOther.isLedgerCounted).toBe(true);
    });
  });

  describe('D. providerInvoice 작성일 실재 및 사업자번호 더미 거부', () => {
    const supplier: PartySnapshot = {
      corp_num: '2208162517',
      corp_name: '(주)공급자',
      ceo_name: '홍길동',
      addr: '서울시 강남구',
    };
    const buyer: PartySnapshot = {
      corp_num: '1018100340',
      corp_name: '(주)공급받는자',
      ceo_name: '이순신',
      addr: '부산시 해운대구',
    };
    const validItems: TaxInvoiceItem[] = [
      { name: '품목A', qty: 1, unit_price: 10000, supply: 10000, tax: 1000 },
    ];

    it('11. 작성일 2026-13-99 및 2026-02-30 거부', () => {
      const res1 = toProviderInvoice({ write_date: '2026-13-99', items: validItems }, supplier, buyer);
      expect(res1.ok).toBe(false);
      if (!res1.ok) {
        expect(res1.code).toBe('INVALID_DATE');
      }

      const res2 = toProviderInvoice({ write_date: '2026-02-30', items: validItems }, supplier, buyer);
      expect(res2.ok).toBe(false);
      if (!res2.ok) {
        expect(res2.code).toBe('INVALID_DATE');
      }
    });

    it('12. 더미 사업자번호 1234567890 거부', () => {
      const res = validateBizNo('1234567890');
      expect(res.ok).toBe(false);
    });
  });
});
