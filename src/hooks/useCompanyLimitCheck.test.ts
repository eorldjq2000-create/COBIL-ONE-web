import { describe, it, expect } from 'vitest';
import { evaluateCompanyLimit } from './useCompanyLimitCheck';

describe('useCompanyLimitCheck - evaluateCompanyLimit', () => {
  it('체험 회사 직원 3명·회사 문서 maxStaff 1 → 아무도 차단 안 됨', () => {
    // 체험 회사: headcount 3명, joinCap 1명 (기존 maxStaff 1 상당)
    const staff1 = evaluateCompanyLimit({ joinCap: 1, headcount: 3 }, 'staff');
    const staff2 = evaluateCompanyLimit({ joinCap: 1, headcount: 3 }, 'staff');
    const staff3 = evaluateCompanyLimit({ joinCap: 1, headcount: 3 }, 'staff');

    // 기존 구현에서는 직급/가입일 하위 2명이 차단되었으나, 신규 구현에서는 아무도 차단되지 않음
    expect(staff1.isBlocked).toBe(false);
    expect(staff2.isBlocked).toBe(false);
    expect(staff3.isBlocked).toBe(false);
  });

  it('초과 시 일반 직원은 차단되지 않고 경고도 없이 정상 통과', () => {
    const staffResult = evaluateCompanyLimit({ joinCap: 1, headcount: 3 }, 'staff');
    expect(staffResult.isBlocked).toBe(false);
    expect(staffResult.isWarning).toBe(false);
    expect(staffResult.warningMessage).toBe('');
  });

  it('초과 시 대표(master)만 경고 배너 활성화 (차단은 없음)', () => {
    const masterResult = evaluateCompanyLimit({ joinCap: 1, headcount: 3 }, 'master');
    expect(masterResult.isBlocked).toBe(false);
    expect(masterResult.isWarning).toBe(true);
    expect(masterResult.warningMessage).toContain('초과');
  });

  it('정원 이내일 때는 대표(master)에게도 경고 없음', () => {
    const withinCapResult = evaluateCompanyLimit({ joinCap: 5, headcount: 3 }, 'master');
    expect(withinCapResult.isBlocked).toBe(false);
    expect(withinCapResult.isWarning).toBe(false);
    expect(withinCapResult.warningMessage).toBe('');
  });
});
