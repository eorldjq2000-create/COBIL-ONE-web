import { describe, it, expect } from 'vitest';
import { approvalMode, branchOptions, approveBody } from './approveWithBranch.logic';

describe('approveWithBranch.logic', () => {
  describe('approvalMode', () => {
    it('격리 꺼진 회사 + 지점 없음 -> plain', () => {
      const user = { uid: 'u1', is_approved: false, branch_uid: null };
      expect(approvalMode(user, false)).toBe('plain');
    });

    it('격리 켠 회사 + 지점 있음 -> plain', () => {
      const user = { uid: 'u2', is_approved: false, branch_uid: 'br_gangnam' };
      expect(approvalMode(user, true)).toBe('plain');
    });

    it('격리 켠 회사 + 지점 없음 + 미승인 -> pickBranch', () => {
      const user = { uid: 'u3', is_approved: false, branch_uid: null };
      expect(approvalMode(user, true)).toBe('pickBranch');
    });

    it('격리 켠 회사 + 이미 승인된 직원(승인 취소 액션) -> plain', () => {
      const user = { uid: 'u4', is_approved: true, branch_uid: null };
      expect(approvalMode(user, true)).toBe('plain');
    });

    it('격리 켠 회사 + branch_uid 빈 문자열 -> pickBranch', () => {
      const user = { uid: 'u5', is_approved: false, branch_uid: '' };
      expect(approvalMode(user, true)).toBe('pickBranch');
    });

    it('격리 켠 회사 + branch_uid 공백 문자열 -> pickBranch', () => {
      const user = { uid: 'u6', is_approved: false, branch_uid: '   ' };
      expect(approvalMode(user, true)).toBe('pickBranch');
    });

    it('격리 켠 회사 + user가 null/undefined인 경우 -> pickBranch', () => {
      expect(approvalMode(null, true)).toBe('pickBranch');
      expect(approvalMode(undefined, true)).toBe('pickBranch');
    });
  });

  describe('branchOptions', () => {
    it('본사 맨 앞, 이름순 정렬, 중복 제거', () => {
      const rawList = [
        { uid: 'br_b', name: '부산지점' },
        { uid: 'br_a', name: '강남지점' },
        { uid: 'HQ', name: '본사중복' },
        { uid: 'br_b', name: '부산지점중복' },
        { uid: 'br_c', name: '대구지점' },
      ];

      const options = branchOptions(rawList);
      expect(options).toEqual([
        { uid: 'HQ', label: '본사' },
        { uid: 'br_a', label: '강남지점' },
        { uid: 'br_c', label: '대구지점' },
        { uid: 'br_b', label: '부산지점' },
      ]);
    });

    it('null/undefined/빈 배열 입력 시 본사만 반환', () => {
      expect(branchOptions(null)).toEqual([{ uid: 'HQ', label: '본사' }]);
      expect(branchOptions(undefined)).toEqual([{ uid: 'HQ', label: '본사' }]);
      expect(branchOptions([])).toEqual([{ uid: 'HQ', label: '본사' }]);
    });
  });

  describe('approveBody', () => {
    it('요청 본문 형태 검증', () => {
      const user = { uid: 'user_123' };
      const body = approveBody(user, 'branch_abc');
      expect(body).toEqual({
        targetUid: 'user_123',
        updates: { is_approved: true },
        approveBranchUid: 'branch_abc',
      });
    });
  });
});
