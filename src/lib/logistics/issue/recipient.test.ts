import { describe, expect, it } from 'vitest';
import { validateRecipient } from './recipient';

describe('validateRecipient (§11 시험 3)', () => {
  const baseValidInput = {
    name: '홍길동',
    phone: '010-1234-5678',
    zip: '06236',
    address: '서울특별시 강남구 테헤란로 123',
    address_detail: '101동 202호',
  };

  it('정상적인 입력을 전달하면 ok:true와 정규화된 값을 반환한다', () => {
    const res = validateRecipient(baseValidInput);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.name).toBe('홍길동');
      expect(res.value.phone).toBe('01012345678');
      expect(res.value.zip).toBe('06236');
      expect(res.value.address).toBe('서울특별시 강남구 테헤란로 123');
      expect(res.value.address_detail).toBe('101동 202호');
    }
  });

  describe('전화번호 검증', () => {
    it('010-1234-5678, 01012345678은 통과하고 하이픈이 제거된다', () => {
      const res1 = validateRecipient({ ...baseValidInput, phone: '010-1234-5678' });
      expect(res1.ok).toBe(true);
      if (res1.ok) expect(res1.value.phone).toBe('01012345678');

      const res2 = validateRecipient({ ...baseValidInput, phone: '01012345678' });
      expect(res2.ok).toBe(true);
      if (res2.ok) expect(res2.value.phone).toBe('01012345678');
    });

    it('0212345678(02 시작 10자리)은 통과한다', () => {
      const res = validateRecipient({ ...baseValidInput, phone: '02-1234-5678' });
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.value.phone).toBe('0212345678');
    });

    it('+82 국가번호 형식은 거부된다', () => {
      const res1 = validateRecipient({ ...baseValidInput, phone: '+82 10-1234-5678' });
      expect(res1.ok).toBe(false);

      const res2 = validateRecipient({ ...baseValidInput, phone: '+821012345678' });
      expect(res2.ok).toBe(false);
    });

    it('8자리(짧음) 또는 13자리(김) 전화번호는 거부된다', () => {
      const resShort = validateRecipient({ ...baseValidInput, phone: '02123456' });
      expect(resShort.ok).toBe(false);

      const resLong = validateRecipient({ ...baseValidInput, phone: '0101234567890' });
      expect(resLong.ok).toBe(false);
    });

    it('허용되지 않는 앞자리 접두어는 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, phone: '09912345678' });
      expect(res.ok).toBe(false);
    });
  });

  describe('우편번호 검증', () => {
    it('숫자 4자리 우편번호는 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, zip: '0623' });
      expect(res.ok).toBe(false);
    });

    it('공백이 포함된 우편번호(06 236)는 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, zip: '06 236' });
      expect(res.ok).toBe(false);
    });

    it('영문이 포함된 우편번호는 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, zip: '0623A' });
      expect(res.ok).toBe(false);
    });
  });

  describe('주소 검증', () => {
    it('주소가 4자 이하이면 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, address: '서울시' });
      expect(res.ok).toBe(false);
    });

    it('주소가 201자 이상이면 거부된다', () => {
      const longAddress = '가'.repeat(201);
      const res = validateRecipient({ ...baseValidInput, address: longAddress });
      expect(res.ok).toBe(false);
    });

    it('주소에 제어문자나 <script> 태그가 있으면 거부된다', () => {
      const resControl = validateRecipient({ ...baseValidInput, address: '서울시 강남구\x00 테헤란로' });
      expect(resControl.ok).toBe(false);

      const resScript = validateRecipient({ ...baseValidInput, address: '서울시 강남구 <script>alert(1)</script>' });
      expect(resScript.ok).toBe(false);
    });
  });

  describe('이름 검증', () => {
    it('이름이 공백만 있거나 빈 문자열이면 거부된다', () => {
      const resSpace = validateRecipient({ ...baseValidInput, name: '   ' });
      expect(resSpace.ok).toBe(false);

      const resEmpty = validateRecipient({ ...baseValidInput, name: '' });
      expect(resEmpty.ok).toBe(false);
    });

    it('이름이 31자 이상이면 거부된다', () => {
      const longName = '홍'.repeat(31);
      const res = validateRecipient({ ...baseValidInput, name: longName });
      expect(res.ok).toBe(false);
    });

    it('이름에 < 또는 > 문자가 있으면 거부된다', () => {
      const res = validateRecipient({ ...baseValidInput, name: '홍<길>동' });
      expect(res.ok).toBe(false);
    });
  });

  describe('상세주소 검증', () => {
    it('상세주소가 100자 이하이면 허용된다', () => {
      const detail = 'A'.repeat(100);
      const res = validateRecipient({ ...baseValidInput, address_detail: detail });
      expect(res.ok).toBe(true);
    });

    it('상세주소가 101자 이상이면 거부된다', () => {
      const detail = 'A'.repeat(101);
      const res = validateRecipient({ ...baseValidInput, address_detail: detail });
      expect(res.ok).toBe(false);
    });
  });

  describe('루트 입력 검증', () => {
    it('null이나 원시 타입이 전달되면 INVALID_INPUT을 반환한다', () => {
      expect(validateRecipient(null).ok).toBe(false);
      expect(validateRecipient(undefined).ok).toBe(false);
      expect(validateRecipient('문자열').ok).toBe(false);
    });
  });
});
