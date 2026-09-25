import { describe, expect, it } from 'vitest';
import { isHqBranch, sameBranch } from './isHqBranch';

describe('isHqBranch', () => {
  it('returns true for HQ, 본사, " hq ", and Headquarters', () => {
    expect(isHqBranch('HQ')).toBe(true);
    expect(isHqBranch('본사')).toBe(true);
    expect(isHqBranch(' hq ')).toBe(true);
    expect(isHqBranch('Headquarters')).toBe(true);
    expect(isHqBranch('headquarters')).toBe(true);
    expect(isHqBranch('HEADQUARTERS')).toBe(true);
  });

  it('returns false for empty string, null, undefined, whitespace, and non-HQ branches', () => {
    expect(isHqBranch('')).toBe(false);
    expect(isHqBranch('   ')).toBe(false);
    expect(isHqBranch(null)).toBe(false);
    expect(isHqBranch(undefined)).toBe(false);
    expect(isHqBranch('강남')).toBe(false);
    expect(isHqBranch('BRANCH-SEOUL')).toBe(false);
  });
});

describe('sameBranch', () => {
  it('returns true when both are HQ variants', () => {
    expect(sameBranch('HQ', '본사')).toBe(true);
    expect(sameBranch('본사', 'HQ')).toBe(true);
    expect(sameBranch(' hq ', 'Headquarters')).toBe(true);
    expect(sameBranch('본사', '본사')).toBe(true);
  });

  it('returns true when both have the same normalized non-HQ branch', () => {
    expect(sameBranch('강남', '강남')).toBe(true);
    expect(sameBranch(' BRANCH-1 ', 'branch-1')).toBe(true);
    expect(sameBranch('BUSAN', 'busan')).toBe(true);
  });

  it('returns false when one is HQ and the other is not', () => {
    expect(sameBranch('HQ', '강남')).toBe(false);
    expect(sameBranch('본사', 'BRANCH-SEOUL')).toBe(false);
    expect(sameBranch('강남', 'HQ')).toBe(false);
  });

  it('returns false when either branch is empty or null or different', () => {
    expect(sameBranch('', '')).toBe(false);
    expect(sameBranch(null, null)).toBe(false);
    expect(sameBranch('강남', '')).toBe(false);
    expect(sameBranch('', '강남')).toBe(false);
    expect(sameBranch('강남', '서초')).toBe(false);
    expect(sameBranch('HQ', '')).toBe(false);
  });
});
