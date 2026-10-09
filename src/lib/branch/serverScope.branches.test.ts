import { describe, expect, it } from 'vitest';
import { applyBranchesParam } from './serverScope';

describe('applyBranchesParam', () => {
  it('지점 사용자(scope가 string[]): 다른 지점 파라미터를 넘겨도 자기 scope 그대로 유지', () => {
    const branchUserScope = ['my-branch', '공통'];
    const result = applyBranchesParam(branchUserScope, 'other-branch,unauthorized-branch');
    expect(result).toEqual(['my-branch', '공통']);
  });

  it('전사 사용자 + "a,b" 파라미터: ["a", "b"] 반환', () => {
    const result = applyBranchesParam('ALL', 'a,b');
    expect(result).toEqual(['a', 'b']);
  });

  it('전사 사용자 + ""(빈 문자열) 또는 null/undefined: "ALL" 반환', () => {
    expect(applyBranchesParam('ALL', '')).toBe('ALL');
    expect(applyBranchesParam('ALL', null)).toBe('ALL');
    expect(applyBranchesParam('ALL', undefined)).toBe('ALL');
    expect(applyBranchesParam('ALL', '   ,   ')).toBe('ALL');
  });

  it('전사 사용자 + 31개 지점: 최대 30개까지만 반환', () => {
    const branches = Array.from({ length: 31 }, (_, i) => `branch_${i + 1}`).join(',');
    const result = applyBranchesParam('ALL', branches);
    expect(Array.isArray(result)).toBe(true);
    if (Array.isArray(result)) {
      expect(result).toHaveLength(30);
      expect(result[0]).toBe('branch_1');
      expect(result[29]).toBe('branch_30');
    }
  });

  it('전사 사용자 + 중복·공백 포함 문자열: 중복 제거 및 공백 정리', () => {
    const result = applyBranchesParam('ALL', '  alpha , beta , alpha,  gamma ,  , beta  ');
    expect(result).toEqual(['alpha', 'beta', 'gamma']);
  });
});
