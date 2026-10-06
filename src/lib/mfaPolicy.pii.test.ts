import { describe, expect, it } from 'vitest';
import {
  MFA_PII_PERMISSION_KEYS,
  MfaPiiPermissionKey,
  isMfaMandatoryForPii,
} from './mfaPolicy';

describe('mfaPolicy PII permission tests', () => {
  it('MFA_PII_PERMISSION_KEYS는 개인정보 관련 6개 키를 포함한다', () => {
    expect(MFA_PII_PERMISSION_KEYS).toEqual([
      'canViewHR',
      'canViewAllPayroll',
      'canViewEvaluations',
      'canViewFinance',
      'canManageSettings',
      'canManageEmployeeId',
    ]);
    expect(MFA_PII_PERMISSION_KEYS.length).toBe(6);
  });

  MFA_PII_PERMISSION_KEYS.forEach((targetKey) => {
    it(`키 ${targetKey} 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`, () => {
      const hasPermission = (k: MfaPiiPermissionKey) => k === targetKey;
      expect(isMfaMandatoryForPii(hasPermission)).toBe(true);
    });
  });

  it('6개 키가 모두 거짓일 때 isMfaMandatoryForPii는 false를 반환한다', () => {
    const hasPermission = () => false;
    expect(isMfaMandatoryForPii(hasPermission)).toBe(false);
  });
});
