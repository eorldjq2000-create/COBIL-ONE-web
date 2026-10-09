import { describe, it, expect } from 'vitest';
import { validateBizNo, normalizeApprovalNo } from './validators';

describe('taxInvoice/validators (시험 5 & 시험 6)', () => {
  describe('시험 5: 사업자번호 검증 (validateBizNo)', () => {
    it('정상 사업자번호 검증 성공 (유효 번호 1018100340 및 2208162517)', () => {
      const res1 = validateBizNo('1018100340');
      expect(res1.ok).toBe(true);
      if (!res1.ok) return;
      expect(res1.bizNo).toBe('1018100340');

      const res2 = validateBizNo('2208162517');
      expect(res2.ok).toBe(true);
      if (!res2.ok) return;
      expect(res2.bizNo).toBe('2208162517');
    });

    it('하이픈 및 공백이 포함된 사업자번호 정규화 후 통과', () => {
      const res = validateBizNo(' 220 - 81 - 62517 ');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.bizNo).toBe('2208162517');
    });

    it('전각 숫자가 포함된 사업자번호 반각 변환 후 통과', () => {
      const res = validateBizNo('２２０-８１-６２５１７');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.bizNo).toBe('2208162517');
    });

    it('더미 번호 (1234567890 및 동일 숫자 10개) 거부', () => {
      expect(validateBizNo('1234567890').ok).toBe(false);
      expect(validateBizNo('0000000000').ok).toBe(false);
      expect(validateBizNo('1111111111').ok).toBe(false);
    });

    it('체크섬 불일치 (마지막 자리 틀림) 거부', () => {
      // 2208162517의 끝자리를 8로 변경 -> 체크섬 불일치
      const res = validateBizNo('2208162518');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.reason).toBe('CHECKSUM_FAILED');
    });

    it('9자리 사업자번호 거부', () => {
      const res = validateBizNo('123456789');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.reason).toBe('INVALID_LENGTH');
    });

    it('13자리 주민등록번호 형태 거부', () => {
      const res1 = validateBizNo('900101-1234567');
      expect(res1.ok).toBe(false);
      if (res1.ok) return;
      expect(res1.reason).toBe('RESIDENT_NUMBER_NOT_ALLOWED');

      const res2 = validateBizNo('9001011234567');
      expect(res2.ok).toBe(false);
      if (res2.ok) return;
      expect(res2.reason).toBe('RESIDENT_NUMBER_NOT_ALLOWED');
    });
  });

  describe('시험 6: 승인번호 정규화 (normalizeApprovalNo)', () => {
    it('표준 승인번호 (20261009-41000000-12345678) 정상 정규화', () => {
      const res = normalizeApprovalNo('20261009-41000000-12345678');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.approvalNo).toBe('20261009-41000000-12345678');
      expect(res.compact).toBe('202610094100000012345678');
    });

    it('공백 포함 승인번호 공백 제거 후 정상 정규화', () => {
      const res = normalizeApprovalNo(' 20261009 - 41000000 - 12345678 ');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.approvalNo).toBe('20261009-41000000-12345678');
      expect(res.compact).toBe('202610094100000012345678');
    });

    it('하이픈 없는 24자리 승인번호 하이픈 삽입 정규화', () => {
      const res = normalizeApprovalNo('202610094100000012345678');
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.approvalNo).toBe('20261009-41000000-12345678');
      expect(res.compact).toBe('202610094100000012345678');
    });

    it('23자리 승인번호 거부 (INVALID_LENGTH)', () => {
      const res = normalizeApprovalNo('20261009-41000000-1234567'); // 23자리
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.reason).toBe('INVALID_LENGTH');
    });

    it('영문이 포함된 승인번호 거부 (INVALID_FORMAT)', () => {
      const res = normalizeApprovalNo('20261009-41000000-1234567A');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.reason).toBe('INVALID_FORMAT');
    });

    it('하이픈 위치가 어긋난 승인번호 거부 (INVALID_FORMAT)', () => {
      const res = normalizeApprovalNo('202610-0941000000-12345678');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.reason).toBe('INVALID_FORMAT');
    });
  });
});
