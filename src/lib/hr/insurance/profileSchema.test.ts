import { describe, expect, it } from 'vitest';
import { parseHrFilingProfile } from './profileSchema';

describe('parseHrFilingProfile', () => {
  it('사업자번호 정상 1개, 하이픈 포함, 전각 숫자 검증 및 정규화', () => {
    // 정상 1개 (국세청 검증식 통과)
    const res1 = parseHrFilingProfile({ business_reg_no: '1208147521' });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.profile.business_reg_no).toBe('1208147521');
    }

    // 하이픈 포함
    const res2 = parseHrFilingProfile({ business_reg_no: '120-81-47521' });
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.profile.business_reg_no).toBe('1208147521');
    }

    // 전각 숫자 및 하이픈
    const res3 = parseHrFilingProfile({ business_reg_no: '１２０-８１-４７５２１' });
    expect(res3.ok).toBe(true);
    if (res3.ok) {
      expect(res3.profile.business_reg_no).toBe('1208147521');
    }
  });

  it('사업자번호 검증식 틀림 및 9자리 오류 검증', () => {
    // 검증식 틀림
    const resBadChecksum = parseHrFilingProfile({ business_reg_no: '1208147522' });
    expect(resBadChecksum.ok).toBe(false);
    if (!resBadChecksum.ok) {
      expect(resBadChecksum.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'business_reg_no', code: 'INVALID_CHECKSUM' }),
        ])
      );
    }

    // 9자리 숫자
    const res9Digits = parseHrFilingProfile({ business_reg_no: '120814752' });
    expect(res9Digits.ok).toBe(false);
    if (!res9Digits.ok) {
      expect(res9Digits.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'business_reg_no', code: 'INVALID_FORMAT' }),
        ])
      );
    }
  });

  it('사업장관리번호 11자리·하이픈 정규화 및 10자리·문자 오류 검증', () => {
    // 11자리 정상
    const res11 = parseHrFilingProfile({ insurance_site_no: '12081475210' });
    expect(res11.ok).toBe(true);
    if (res11.ok) {
      expect(res11.profile.insurance_site_no).toBe('12081475210');
    }

    // 하이픈 포함 11자리
    const resHyphen = parseHrFilingProfile({ insurance_site_no: '120-81-47521-0' });
    expect(resHyphen.ok).toBe(true);
    if (resHyphen.ok) {
      expect(resHyphen.profile.insurance_site_no).toBe('12081475210');
    }

    // 10자리 오류
    const res10 = parseHrFilingProfile({ insurance_site_no: '1208147521' });
    expect(res10.ok).toBe(false);
    if (!res10.ok) {
      expect(res10.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'insurance_site_no', code: 'INVALID_FORMAT' }),
        ])
      );
    }

    // 문자 포함 오류
    const resAlpha = parseHrFilingProfile({ insurance_site_no: '1208147521A' });
    expect(resAlpha.ok).toBe(false);
    if (!resAlpha.ok) {
      expect(resAlpha.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'insurance_site_no', code: 'INVALID_FORMAT' }),
        ])
      );
    }
  });

  it('이름 51자·공백만 오류 검증 및 정상 공백 제거', () => {
    // 51자 오류
    const longName = '가'.repeat(51);
    const res51 = parseHrFilingProfile({ employer_name: longName });
    expect(res51.ok).toBe(false);
    if (!res51.ok) {
      expect(res51.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'employer_name', code: 'INVALID_LENGTH' }),
        ])
      );
    }

    // 공백만 오류
    const resBlank = parseHrFilingProfile({ employer_name: '    ' });
    expect(resBlank.ok).toBe(false);
    if (!resBlank.ok) {
      expect(resBlank.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'employer_name', code: 'INVALID_LENGTH' }),
        ])
      );
    }

    // 정상 트리밍
    const resTrim = parseHrFilingProfile({ employer_name: '  홍길동  ' });
    expect(resTrim.ok).toBe(true);
    if (resTrim.ok) {
      expect(resTrim.profile.employer_name).toBe('홍길동');
    }
  });

  it('전화 정규화(숫자 9~11자리, 하이픈 제거, 전각 변환, 빈 값 허용)', () => {
    const resPhone = parseHrFilingProfile({ phone: '02-1234-5678' });
    expect(resPhone.ok).toBe(true);
    if (resPhone.ok) {
      expect(resPhone.profile.phone).toBe('0212345678');
    }

    const resMobile = parseHrFilingProfile({ phone: '０１０-９８７６-５４３２' });
    expect(resMobile.ok).toBe(true);
    if (resMobile.ok) {
      expect(resMobile.profile.phone).toBe('01098765432');
    }

    const resEmpty = parseHrFilingProfile({ phone: '' });
    expect(resEmpty.ok).toBe(true);
    if (resEmpty.ok) {
      expect(resEmpty.profile.phone).toBe('');
    }

    const resInvalidPhone = parseHrFilingProfile({ phone: '12345' });
    expect(resInvalidPhone.ok).toBe(false);
    if (!resInvalidPhone.ok) {
      expect(resInvalidPhone.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'phone', code: 'INVALID_PHONE' }),
        ])
      );
    }
  });

  it('모르는 키 400 (UNKNOWN_FIELD) 검증', () => {
    const resUnknown = parseHrFilingProfile({
      business_reg_no: '120-81-47521',
      unknown_field: 'hacked',
    });
    expect(resUnknown.ok).toBe(false);
    if (!resUnknown.ok) {
      expect(resUnknown.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'unknown_field', code: 'UNKNOWN_FIELD' }),
        ])
      );
    }
  });
});
