import { describe, expect, it } from 'vitest';
import { toggleBranch, toBranchesParam } from './branchMultiSelect.logic';

describe('branchMultiSelect.logic', () => {
  describe('toggleBranch', () => {
    it('체크 시 목록에 추가', () => {
      expect(toggleBranch([], 'HQ', true)).toEqual(['HQ']);
      expect(toggleBranch(['HQ'], 'B1', true)).toEqual(['HQ', 'B1']);
    });

    it('이미 존재하는 uid 체크 시 중복 추가 방지', () => {
      expect(toggleBranch(['HQ', 'B1'], 'HQ', true)).toEqual(['HQ', 'B1']);
    });

    it('체크 해제 시 목록에서 제거', () => {
      expect(toggleBranch(['HQ', 'B1'], 'HQ', false)).toEqual(['B1']);
      expect(toggleBranch(['B1'], 'B1', false)).toEqual([]);
    });

    it('존재하지 않는 uid 체크 해제 시 원래 목록 유지', () => {
      expect(toggleBranch(['HQ'], 'B1', false)).toEqual(['HQ']);
    });

    it('max 제한 도달 시 추가하지 않음', () => {
      const selected = Array.from({ length: 30 }, (_, i) => `b_${i}`);
      const result = toggleBranch(selected, 'b_new', true, 30);
      expect(result).toHaveLength(30);
      expect(result).not.toContain('b_new');
    });
  });

  describe('toBranchesParam', () => {
    it('0개이면 null (전체 보기 의미)', () => {
      expect(toBranchesParam([])).toBeNull();
      expect(toBranchesParam([] as string[])).toBeNull();
    });

    it('1개 이상이면 쉼표로 연결된 문자열 반환', () => {
      expect(toBranchesParam(['HQ'])).toBe('HQ');
      expect(toBranchesParam(['HQ', 'B1'])).toBe('HQ,B1');
      expect(toBranchesParam(['B1', 'B2', 'B3'])).toBe('B1,B2,B3');
    });
  });
});
