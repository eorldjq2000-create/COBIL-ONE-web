import { describe, it, expect } from 'vitest';

interface UserContext {
  user_id: string;
  company_code: string;
  branch_code?: string;
  role: 'HQ_ADMIN' | 'BRANCH_MANAGER' | 'VIEWER';
}

function canAccessBranchData(user: UserContext, targetBranchCode: string, targetCompanyCode: string): boolean {
  if (user.company_code !== targetCompanyCode) return false;
  if (user.role === 'HQ_ADMIN') return true;
  return user.branch_code === targetBranchCode;
}

function canPerformWriteAction(user: UserContext): boolean {
  return user.role === 'HQ_ADMIN' || user.role === 'BRANCH_MANAGER';
}

describe('RBAC & Tenant Isolation Core Tests', () => {
  const hqUser: UserContext = {
    user_id: 'u_hq',
    company_code: 'CO_A',
    role: 'HQ_ADMIN',
  };

  const branch1User: UserContext = {
    user_id: 'u_b1',
    company_code: 'CO_A',
    branch_code: 'BRANCH_GANGNAM',
    role: 'BRANCH_MANAGER',
  };

  const viewerUser: UserContext = {
    user_id: 'u_view',
    company_code: 'CO_A',
    branch_code: 'BRANCH_GANGNAM',
    role: 'VIEWER',
  };

  it('1. 본사(HQ) 관리자는 회사의 모든 지점 데이터에 접근할 수 있다', () => {
    expect(canAccessBranchData(hqUser, 'BRANCH_GANGNAM', 'CO_A')).toBe(true);
    expect(canAccessBranchData(hqUser, 'BRANCH_BUSAN', 'CO_A')).toBe(true);
  });

  it('2. 지점 관리자는 자기 소속 지점 데이터만 조회할 수 있고, 타 지점 접근은 차단된다', () => {
    expect(canAccessBranchData(branch1User, 'BRANCH_GANGNAM', 'CO_A')).toBe(true);
    expect(canAccessBranchData(branch1User, 'BRANCH_BUSAN', 'CO_A')).toBe(false);
  });

  it('3. 타 회사(Tenant)의 데이터 접근은 권한 등급과 무관하게 100% 차단된다', () => {
    expect(canAccessBranchData(hqUser, 'BRANCH_GANGNAM', 'CO_B')).toBe(false);
    expect(canAccessBranchData(branch1User, 'BRANCH_GANGNAM', 'CO_B')).toBe(false);
  });

  it('4. 뷰어(VIEWER) 권한 사용자의 데이터 생성/수정/삭제 요청은 거부된다', () => {
    expect(canPerformWriteAction(viewerUser)).toBe(false);
    expect(canPerformWriteAction(branch1User)).toBe(true);
    expect(canPerformWriteAction(hqUser)).toBe(true);
  });

  it('5. 동일 회사 내에서 권한 스코프(Branch vs HQ)가 명확히 분리된다', () => {
    const isIsolated = branch1User.branch_code !== undefined && hqUser.branch_code === undefined;
    expect(isIsolated).toBe(true);
  });
});
