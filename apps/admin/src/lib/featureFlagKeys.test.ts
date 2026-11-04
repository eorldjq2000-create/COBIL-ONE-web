import { describe, it, expect } from 'vitest';
import {
  GLOBAL_FLAG_KEYS,
  COMPANY_FLAG_KEYS,
  isGlobalFlagKey,
  isCompanyFlagKey,
} from './featureFlagKeys';

describe('featureFlagKeys', () => {
  it('상수 값 정확성 검증', () => {
    expect(GLOBAL_FLAG_KEYS).toEqual(['isAutoPayReady', 'isDocAiReady']);
    expect(COMPANY_FLAG_KEYS).toEqual(['isDemoMode', 'docAiPilot']);
  });

  describe('isGlobalFlagKey', () => {
    it('유효한 전역 플래그 키 허용', () => {
      expect(isGlobalFlagKey('isAutoPayReady')).toBe(true);
      expect(isGlobalFlagKey('isDocAiReady')).toBe(true);
    });

    it('변형 및 부적격 값 거부', () => {
      expect(isGlobalFlagKey('isdocaiready')).toBe(false);
      expect(isGlobalFlagKey('isautopayready')).toBe(false);
      expect(isGlobalFlagKey('__proto__')).toBe(false);
      expect(isGlobalFlagKey('constructor')).toBe(false);
      expect(isGlobalFlagKey(123)).toBe(false);
      expect(isGlobalFlagKey(null)).toBe(false);
      expect(isGlobalFlagKey(undefined)).toBe(false);
      expect(isGlobalFlagKey({})).toBe(false);
      expect(isGlobalFlagKey([])).toBe(false);
      expect(isGlobalFlagKey('')).toBe(false);
    });
  });

  describe('isCompanyFlagKey', () => {
    it('유효한 회사 플래그 키 허용', () => {
      expect(isCompanyFlagKey('isDemoMode')).toBe(true);
      expect(isCompanyFlagKey('docAiPilot')).toBe(true);
    });

    it('변형 및 부적격 값 거부', () => {
      expect(isCompanyFlagKey('isdemomode')).toBe(false);
      expect(isCompanyFlagKey('docaipilot')).toBe(false);
      expect(isCompanyFlagKey('__proto__')).toBe(false);
      expect(isCompanyFlagKey('constructor')).toBe(false);
      expect(isCompanyFlagKey(123)).toBe(false);
      expect(isCompanyFlagKey(null)).toBe(false);
      expect(isCompanyFlagKey(undefined)).toBe(false);
      expect(isCompanyFlagKey({})).toBe(false);
      expect(isCompanyFlagKey([])).toBe(false);
      expect(isCompanyFlagKey('')).toBe(false);
    });
  });
});
