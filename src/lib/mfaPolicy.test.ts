import { describe, it, expect } from 'vitest';
import {
  isMfaMandatory,
  isMfaPendingAllowedPath,
  isMfaSatisfied,
  MFA_PENDING_ALLOWED_PATHS,
} from './mfaPolicy';

describe('mfaPolicy', () => {
  describe('isMfaMandatory', () => {
    it('대표, 이사, master 계정은 필수(true)여야 한다', () => {
      expect(isMfaMandatory({ role: 'master' })).toBe(true);
      expect(isMfaMandatory({ role: 'master', rank: '사원' })).toBe(true);
      expect(isMfaMandatory({ rank: '대표' })).toBe(true);
      expect(isMfaMandatory({ rank: '이사' })).toBe(true);
    });

    it('지점장, 부장, 사원 등 그 이하 직급은 선택(false)이어야 한다', () => {
      expect(isMfaMandatory({ rank: '지점장' })).toBe(false);
      expect(isMfaMandatory({ rank: '부장' })).toBe(false);
      expect(isMfaMandatory({ rank: '팀장' })).toBe(false);
      expect(isMfaMandatory({ rank: '차장' })).toBe(false);
      expect(isMfaMandatory({ rank: '과장' })).toBe(false);
      expect(isMfaMandatory({ rank: '대리' })).toBe(false);
      expect(isMfaMandatory({ rank: '주임' })).toBe(false);
      expect(isMfaMandatory({ rank: '사원' })).toBe(false);
    });

    it('사용자 정보가 비어있거나 rank가 없으면 false여야 한다', () => {
      expect(isMfaMandatory(null)).toBe(false);
      expect(isMfaMandatory(undefined)).toBe(false);
      expect(isMfaMandatory({})).toBe(false);
      expect(isMfaMandatory({ rank: '알수없음' })).toBe(false);
    });
  });

  describe('isMfaPendingAllowedPath', () => {
    it('허용된 경로는 끝 슬래시 유무와 무관하게 true여야 한다', () => {
      for (const path of MFA_PENDING_ALLOWED_PATHS) {
        expect(isMfaPendingAllowedPath(path)).toBe(true);
        expect(isMfaPendingAllowedPath(`${path}/`)).toBe(true);
      }
    });

    it('허용되지 않은 일반 API 경로는 false여야 한다', () => {
      expect(isMfaPendingAllowedPath('/api/test')).toBe(false);
      expect(isMfaPendingAllowedPath('/api/finance/vat')).toBe(false);
      expect(isMfaPendingAllowedPath('/api/users')).toBe(false);
      expect(isMfaPendingAllowedPath('')).toBe(false);
    });
  });

  describe('isMfaSatisfied', () => {
    it('mfa_enabled가 false 또는 미설정인 사용자는 항상 true여야 한다', () => {
      expect(isMfaSatisfied(null, { mfa_enabled: false })).toBe(true);
      expect(isMfaSatisfied(undefined, {})).toBe(true);
      expect(isMfaSatisfied({ auth_time: 100 }, null)).toBe(true);
    });

    it('mfa_enabled가 true인 사용자는 mfa_auth_time === auth_time(숫자) 일 때만 true여야 한다', () => {
      const authTime = 1711000000;
      expect(
        isMfaSatisfied(
          { auth_time: authTime, mfa_auth_time: authTime },
          { mfa_enabled: true }
        )
      ).toBe(true);

      // 불일치 (새 로그인으로 auth_time 변경)
      expect(
        isMfaSatisfied(
          { auth_time: authTime + 500, mfa_auth_time: authTime },
          { mfa_enabled: true }
        )
      ).toBe(false);

      // mfa_auth_time 누락
      expect(
        isMfaSatisfied({ auth_time: authTime }, { mfa_enabled: true })
      ).toBe(false);

      // decoded 누락
      expect(isMfaSatisfied(null, { mfa_enabled: true })).toBe(false);
      expect(isMfaSatisfied(undefined, { mfa_enabled: true })).toBe(false);

      // 비숫자 타입 방어
      expect(
        isMfaSatisfied(
          { auth_time: '1711000000', mfa_auth_time: '1711000000' } as any,
          { mfa_enabled: true }
        )
      ).toBe(false);
    });
  });
});
