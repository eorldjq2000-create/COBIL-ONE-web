import { describe, it, expect } from 'vitest';
import {
  documentProfileSchema,
  formatBizNo,
  getBase64ByteLength,
  MAX_IMAGE_BYTES,
} from './companyProfile';

describe('companyProfile schema & utilities', () => {
  it('기본 회사 정보가 올바르게 검증된다', () => {
    const valid = {
      company_name: '코빌원 주식회사',
      biz_no: '123-45-67890',
      ceo_name: '홍길동',
      address: '서울특별시 강남구 테헤란로 123',
      phone: '02-1234-5678',
      email: 'contact@cobil.io',
    };
    const result = documentProfileSchema.parse(valid);
    expect(result.company_name).toBe('코빌원 주식회사');
    expect(result.biz_no).toBe('1234567890');
    expect(result.ceo_name).toBe('홍길동');
  });

  it('biz_no 하이픈 입력 시 숫자 10자리만 추출되어 저장된다', () => {
    const parsed = documentProfileSchema.parse({
      company_name: '테스트사',
      biz_no: ' 123 - 45 - 67890 ',
    });
    expect(parsed.biz_no).toBe('1234567890');
  });

  it('biz_no가 10자리가 아니면 검증 실패한다', () => {
    expect(() =>
      documentProfileSchema.parse({
        company_name: '테스트사',
        biz_no: '123-45-678',
      })
    ).toThrow();
  });

  it('회사명이 비어있거나 60자를 초과하면 실패한다', () => {
    expect(() =>
      documentProfileSchema.parse({
        company_name: '',
      })
    ).toThrow();

    expect(() =>
      documentProfileSchema.parse({
        company_name: 'a'.repeat(61),
      })
    ).toThrow();
  });

  it('대표자명이 30자를 초과하면 실패한다', () => {
    expect(() =>
      documentProfileSchema.parse({
        company_name: '테스트',
        ceo_name: 'a'.repeat(31),
      })
    ).toThrow();
  });

  it('이메일 형식이 잘못되었을 때 실패한다', () => {
    expect(() =>
      documentProfileSchema.parse({
        company_name: '테스트',
        email: 'invalid-email',
      })
    ).toThrow();
  });

  it('지원하지 않는 MIME 타입(gif)은 검증 실패한다', () => {
    expect(() =>
      documentProfileSchema.parse({
        company_name: '테스트',
        logo_data_url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      })
    ).toThrow();
  });

  it('200KB를 초과하는 base64 이미지는 검증 실패한다', () => {
    // 201KB 크기의 base64 문자열 생성 (201 * 1024 bytes -> 약 274,000 base64 chars)
    const largeBase64 = 'A'.repeat(Math.ceil((201 * 1024 * 4) / 3));
    expect(() =>
      documentProfileSchema.parse({
        company_name: '테스트',
        logo_data_url: `data:image/png;base64,${largeBase64}`,
      })
    ).toThrow();
  });

  it('200KB 이하의 정상 base64 이미지는 통과한다', () => {
    const smallBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const result = documentProfileSchema.parse({
      company_name: '테스트',
      logo_data_url: `data:image/png;base64,${smallBase64}`,
      seal_data_url: `data:image/png;base64,${smallBase64}`,
    });
    expect(result.logo_data_url).toContain('data:image/png;base64,');
    expect(result.seal_data_url).toContain('data:image/png;base64,');
  });

  it('formatBizNo가 10자리 숫자를 올바른 형식(123-45-67890)으로 변환한다', () => {
    expect(formatBizNo('1234567890')).toBe('123-45-67890');
    expect(formatBizNo('123-45-67890')).toBe('123-45-67890');
    expect(formatBizNo('123')).toBe('123');
    expect(formatBizNo('')).toBe('');
    expect(formatBizNo(null)).toBe('');
    expect(formatBizNo(undefined)).toBe('');
  });

  it('getBase64ByteLength가 패딩 및 크기를 정확히 계산한다', () => {
    expect(getBase64ByteLength('')).toBe(0);
    expect(getBase64ByteLength('YQ==')).toBe(1); // 'a'
    expect(getBase64ByteLength('YWI=')).toBe(2); // 'ab'
    expect(getBase64ByteLength('YWJj')).toBe(3); // 'abc'
    expect(MAX_IMAGE_BYTES).toBe(204800);
  });
});
