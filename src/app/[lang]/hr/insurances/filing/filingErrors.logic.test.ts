import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  API_ERROR_CODES,
  VALIDATION_CODES,
  FILING_ERRORS_KOREAN_STRINGS,
  messageFor,
  isWarningCode,
} from './filingErrors.logic';

describe('filingErrors.logic', () => {
  it('모든 API 오류 코드에 한국어 문구가 정의되어 있어야 한다', () => {
    const expectedApiCodes = [
      'TARGET_IN_BATCH', 'NEEDS_CORRECTION', 'FORM_NOT_AVAILABLE', 'TOO_MANY_LINES',
      'TOO_MANY_CHANGES', 'VERSION_CONFLICT', 'RRN_NOT_ALLOWED_HERE', 'INVALID_STATUS',
      'NO_TARGETS', 'DUPLICATE_TARGET', 'MIXED_EVENT_YEAR', 'INVALID_PERIOD',
      'INVALID_AGENCY_KIND_COMBINATION', 'PROFILE_REQUIRED', 'NO_CONFIRMED_SETTLEMENT',
      'IDEMPOTENCY_CONFLICT', 'FORBIDDEN', 'BRANCH_FORBIDDEN', 'INVALID_SUPPLEMENT_FIELD',
    ];
    for (const code of expectedApiCodes) {
      expect(API_ERROR_CODES[code]).toBeDefined();
      expect(typeof API_ERROR_CODES[code]).toBe('string');
      expect(API_ERROR_CODES[code].length).toBeGreaterThan(0);
    }
  });

  it('14종 검증 코드에 한국어 문구가 정의되어 있어야 한다', () => {
    const expectedValCodes = [
      'DUPLICATE_PERSON', 'SITE_NO_FORMAT', 'REQUIRED', 'CONTROL_CHAR',
      'FORMULA_LIKE', 'CHARSET', 'BYTE_LENGTH', 'CODE_INVALID',
      'AMOUNT_RANGE', 'DATE_INVALID', 'SUM_MISMATCH', 'PREMIUM_MISMATCH',
      'DATE_ORDER', 'SUPPLEMENT_RANGE',
    ];
    expect(expectedValCodes).toHaveLength(14);
    for (const code of expectedValCodes) {
      expect(VALIDATION_CODES[code]).toBeDefined();
      expect(typeof VALIDATION_CODES[code]).toBe('string');
      expect(VALIDATION_CODES[code].length).toBeGreaterThan(0);
    }
  });

  it('FORM_NOT_AVAILABLE 서식 연도 치환이 올바르게 동작해야 한다', () => {
    const msg = messageFor('FORM_NOT_AVAILABLE', { year: 2026 });
    expect(msg).toContain('2026');
    expect(msg).toContain('서식이 아직 준비되지 않았습니다');
  });

  it('모르는 코드는 대체 문구를 반환해야 한다', () => {
    const fallback = messageFor('SOMETHING_UNKNOWN_123');
    expect(fallback).toBe('처리하지 못했습니다(SOMETHING_UNKNOWN_123)');
  });

  it('FORMULA_LIKE와 PREMIUM_MISMATCH만 경고 코드로 판정해야 한다', () => {
    expect(isWarningCode('FORMULA_LIKE')).toBe(true);
    expect(isWarningCode('PREMIUM_MISMATCH')).toBe(true);
    expect(isWarningCode('REQUIRED')).toBe(false);
    expect(isWarningCode('TARGET_IN_BATCH')).toBe(false);
    expect(isWarningCode('UNKNOWN_CODE')).toBe(false);
  });

  it('filingErrors의 모든 한국어 상수가 4개 로케일에 키로 등록되어 있어야 한다', () => {
    const locales = ['ko', 'en', 'ja', 'zh'];
    const repoRoot = path.resolve(__dirname, '../../../../../../');
    for (const loc of locales) {
      const locPath = path.join(repoRoot, `src/locales/${loc}.json`);
      const raw = fs.readFileSync(locPath, 'utf8');
      const data = JSON.parse(raw);
      for (const kStr of FILING_ERRORS_KOREAN_STRINGS) {
        expect(data[kStr], `Missing key in ${loc}.json: ${kStr}`).toBeDefined();
      }
    }
  });
});
