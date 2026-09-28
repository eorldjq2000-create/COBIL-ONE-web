import { describe, expect, it } from 'vitest';
import {
  canPostCompanyWideNotice,
  canWriteNotice,
  getPermissionLevel,
  isLeaderOrMaster,
  RANK_PERMISSION_LEVELS,
} from './noticePermission';

describe('noticePermission lib tests', () => {
  describe('getPermissionLevel & 직급 매핑 검증', () => {
    it('대표 99·이사 9·지점장 8·부장 7·팀장 6 매핑이 규칙과 같음', () => {
      expect(RANK_PERMISSION_LEVELS['대표']).toBe(99);
      expect(RANK_PERMISSION_LEVELS['이사']).toBe(9);
      expect(RANK_PERMISSION_LEVELS['지점장']).toBe(8);
      expect(RANK_PERMISSION_LEVELS['부장']).toBe(7);
      expect(RANK_PERMISSION_LEVELS['팀장']).toBe(6);
      expect(RANK_PERMISSION_LEVELS['차장']).toBe(5);
      expect(RANK_PERMISSION_LEVELS['과장']).toBe(4);
      expect(RANK_PERMISSION_LEVELS['대리']).toBe(3);
      expect(RANK_PERMISSION_LEVELS['주임']).toBe(2);
      expect(RANK_PERMISSION_LEVELS['사원']).toBe(1);
    });

    it('role이 master이면 직급과 무관하게 99 반환', () => {
      expect(getPermissionLevel({ role: 'master', rank: '사원' })).toBe(99);
    });

    it('명시적 permission_level 이 주어져도 저장된 값을 무시하고 rank 기준 산출 (사원은 1)', () => {
      expect(getPermissionLevel({ permission_level: 80, rank: '사원' })).toBe(1);
    });

    it('rank 기반 레벨 정상 산출', () => {
      expect(getPermissionLevel({ rank: '팀장' })).toBe(6);
      expect(getPermissionLevel({ rank: '부장' })).toBe(7);
      expect(getPermissionLevel({ rank: '사원' })).toBe(1);
    });

    it('null/undefined 프로필은 1 반환', () => {
      expect(getPermissionLevel(null)).toBe(1);
      expect(getPermissionLevel(undefined)).toBe(1);
    });
  });

  describe('canWriteNotice 검증', () => {
    it('사원 false', () => {
      expect(canWriteNotice({ role: 'staff', rank: '사원' })).toBe(false);
      expect(canWriteNotice({ rank: '사원' })).toBe(false);
      expect(canWriteNotice({ rank: '과장' })).toBe(false);
      expect(canWriteNotice({ rank: '대리' })).toBe(false);
    });

    it('팀장 true', () => {
      expect(canWriteNotice({ role: 'staff', rank: '팀장' })).toBe(true);
      expect(canWriteNotice({ rank: '팀장' })).toBe(true);
    });

    it('master true', () => {
      expect(canWriteNotice({ role: 'master', rank: '사원' })).toBe(true);
      expect(canWriteNotice({ role: 'master' })).toBe(true);
    });

    it('이사, 부장, 지점장, 대표 true', () => {
      expect(canWriteNotice({ rank: '부장' })).toBe(true);
      expect(canWriteNotice({ rank: '지점장' })).toBe(true);
      expect(canWriteNotice({ rank: '이사' })).toBe(true);
      expect(canWriteNotice({ rank: '대표' })).toBe(true);
    });

    it('규칙 허용 role (manager, director, ceo) true', () => {
      expect(canWriteNotice({ role: 'manager' })).toBe(true);
      expect(canWriteNotice({ role: 'director' })).toBe(true);
      expect(canWriteNotice({ role: 'ceo' })).toBe(true);
    });
  });

  describe('canPostCompanyWideNotice & isLeaderOrMaster 검증', () => {
    it('전체공지 가능 여부: 레벨 6 이상만 true', () => {
      expect(canPostCompanyWideNotice({ rank: '사원' })).toBe(false);
      expect(canPostCompanyWideNotice({ rank: '팀장' })).toBe(true);
      expect(canPostCompanyWideNotice({ role: 'master' })).toBe(true);
    });

    it('isLeaderOrMaster: 팀장 이상 또는 master/admin 만 true', () => {
      expect(isLeaderOrMaster({ rank: '사원' })).toBe(false);
      expect(isLeaderOrMaster({ rank: '과장' })).toBe(false);
      expect(isLeaderOrMaster({ rank: '팀장' })).toBe(true);
      expect(isLeaderOrMaster({ rank: '부장' })).toBe(true);
      expect(isLeaderOrMaster({ role: 'master' })).toBe(true);
      expect(isLeaderOrMaster({ role: 'admin' })).toBe(true);
    });
  });
});
