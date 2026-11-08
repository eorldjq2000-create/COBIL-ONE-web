import { describe, expect, it } from 'vitest';
import {
  getDefaultCustomerForm,
  validateCustomerForm,
  getCustomerValidationMessage,
  getGradeBadgeStyle,
  validateBusinessCardOcrRequest,
  NOTICE_VERSION,
  ALLOWED_EXTRACT_FIELDS,
  DEFAULT_SELECTED_FIELDS,
} from './crmCustomer.logic';

describe('crmCustomer.logic', () => {
  it('getDefaultCustomerForm: 기본값 및 부분 오버라이드 검증', () => {
    const def = getDefaultCustomerForm();
    expect(def.customer_name).toBe('');
    expect(def.customer_grade).toBe('C');
    expect(def.status).toBe('ACTIVE');

    const overridden = getDefaultCustomerForm({
      customer_name: '테스트사',
      customer_grade: 'A',
    });
    expect(overridden.customer_name).toBe('테스트사');
    expect(overridden.customer_grade).toBe('A');
  });

  it('validateCustomerForm: 필수값, 길이, 포맷 검증', () => {
    const valid = getDefaultCustomerForm({
      customer_name: '정상고객사',
      business_number: '123-45-67890',
      contact_email: 'test@domain.com',
      notes: '메모입니다.',
    });
    expect(validateCustomerForm(valid)).toBeNull();

    // 고객사명 누락
    expect(validateCustomerForm({ ...valid, customer_name: '   ' })).toBe('NAME_REQUIRED');

    // 고객사명 100자 초과
    expect(validateCustomerForm({ ...valid, customer_name: 'a'.repeat(101) })).toBe('NAME_TOO_LONG');

    // 사업자등록번호 형식 오류 (한글/특수문자 불가)
    expect(validateCustomerForm({ ...valid, business_number: '123-ab' })).toBe('INVALID_BUSINESS_NUMBER');

    // 이메일 형식 오류
    expect(validateCustomerForm({ ...valid, contact_email: 'invalid-email' })).toBe('INVALID_EMAIL');

    // 메모 1000자 초과
    expect(validateCustomerForm({ ...valid, notes: 'a'.repeat(1001) })).toBe('NOTES_TOO_LONG');
  });

  it('getCustomerValidationMessage: switch 기반 리터럴 번역 매핑 검증', () => {
    const mockT = (key: string) => `[translated:${key}]`;
    expect(getCustomerValidationMessage('NAME_REQUIRED', mockT)).toBe(
      '[translated:고객사명을 입력해주세요.]'
    );
    expect(getCustomerValidationMessage('NAME_TOO_LONG', mockT)).toBe(
      '[translated:고객사명은 100자 이하이어야 합니다.]'
    );
    expect(getCustomerValidationMessage('INVALID_BUSINESS_NUMBER', mockT)).toBe(
      '[translated:사업자등록번호는 숫자와 하이픈만 입력 가능합니다.]'
    );
    expect(getCustomerValidationMessage('INVALID_EMAIL', mockT)).toBe(
      '[translated:올바른 이메일 형식을 입력해주세요.]'
    );
    expect(getCustomerValidationMessage('NOTES_TOO_LONG', mockT)).toBe(
      '[translated:메모는 1000자 이하이어야 합니다.]'
    );
    expect(getCustomerValidationMessage(null, mockT)).toBe('');
  });

  it('getGradeBadgeStyle: 등급별 배지 스타일 결정', () => {
    expect(getGradeBadgeStyle('A').className).toContain('emerald');
    expect(getGradeBadgeStyle('B').className).toContain('blue');
    expect(getGradeBadgeStyle('C').className).toContain('indigo');
    expect(getGradeBadgeStyle('D').className).toContain('neutral');
    expect(getGradeBadgeStyle(undefined).label).toBe('C');
  });

  describe('Business Card OCR logic', () => {
    it('constants verification', () => {
      expect(NOTICE_VERSION).toBe('2026-11-08-v1');
      expect(ALLOWED_EXTRACT_FIELDS).toEqual([
        'company_name',
        'contact_name',
        'email',
        'phone',
        'address',
        'title',
      ]);
      expect(DEFAULT_SELECTED_FIELDS).toEqual([
        'company_name',
        'contact_name',
        'email',
      ]);
    });

    it('명함 OCR 고지 버전 누락 시 요청 차단 실패 확인', () => {
      const res = validateBusinessCardOcrRequest({
        file_id: '11111111-1111-4111-8111-111111111111',
        notice_version: '',
        consent_acknowledged: true,
        selected_fields: ['company_name', 'contact_name', 'email'],
      });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('INVALID_NOTICE_VERSION');
    });

    it('동의 미체크 시 요청 차단', () => {
      const res = validateBusinessCardOcrRequest({
        file_id: '11111111-1111-4111-8111-111111111111',
        notice_version: '2026-11-08-v1',
        consent_acknowledged: false,
        selected_fields: ['company_name', 'contact_name', 'email'],
      });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('CONSENT_REQUIRED');
    });

    it('선택 항목 비어있을 시 차단', () => {
      const res = validateBusinessCardOcrRequest({
        file_id: '11111111-1111-4111-8111-111111111111',
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
        selected_fields: [],
      });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('FIELDS_REQUIRED');
    });

    it('민감정보 선택 시 원천 차단', () => {
      const res = validateBusinessCardOcrRequest({
        file_id: '11111111-1111-4111-8111-111111111111',
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
        selected_fields: ['company_name', 'ssn' as any],
      });
      expect(res.valid).toBe(false);
      expect(res.error).toBe('FORBIDDEN_FIELD');
    });

    it('정상 요청 통과', () => {
      const res = validateBusinessCardOcrRequest({
        file_id: '11111111-1111-4111-8111-111111111111',
        notice_version: '2026-11-08-v1',
        consent_acknowledged: true,
        selected_fields: ['company_name', 'contact_name', 'email'],
      });
      expect(res.valid).toBe(true);
      expect(res.error).toBeUndefined();
    });
  });
});
