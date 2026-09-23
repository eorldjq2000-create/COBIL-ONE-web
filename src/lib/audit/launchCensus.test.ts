import { describe, expect, it } from 'vitest';
import { computeCensus } from '../../../scripts/audit/launch-census-core.mjs';

describe('launchCensus core audit logic', () => {
  it('정상: 12건의 사용자 및 문서 집합에 대해 각 지표 숫자를 정확히 집계한다', () => {
    const fakeUsers = [
      // unverified masters (2건)
      { role: 'master', email_verified: false, is_approved: true },
      { role: 'master', is_approved: true },
      // verified master (1건)
      { role: 'master', email_verified: true, is_approved: true },
      // staff missing approval (1건)
      { role: 'staff' },
      // staff normal approved (1건)
      { role: 'staff', is_approved: true },
      // branch mismatch (3건)
      { role: 'staff', is_approved: true, branch: 'HQ', branch_id: 'BRANCH_1' },
      { role: 'staff', is_approved: true, branch: 'SEOUL' },
      { role: 'staff', is_approved: true, branch: 'BUSAN', branch_id: 'JEJU' },
      // withdrawn (2종 각 1건)
      { role: 'staff', is_approved: true, status: 'WITHDRAWN' },
      { role: 'staff', is_approved: true, is_withdrawn: true },
      // users with serviceCredits (2건)
      { role: 'staff', is_approved: true, serviceCredits: 500 },
      { role: 'staff', is_approved: true, serviceCredits: 1000 },
    ];

    const fakeAdmins = [
      { email: 'admin1@cobil.kr', superAdmin: true },
      { email: 'admin2@cobil.kr' }, // superAdmin 필드 누락 (1건)
    ];

    const fakeCompanies = [
      { name: 'Comp A', serviceCredits: 2000 },
      { name: 'Comp B' },
    ];

    const fakeBranchCodes = [{ code: 'HQ' }, { code: 'BRANCH_1' }];

    const result = computeCensus({
      users: fakeUsers,
      companies: fakeCompanies,
      admins: fakeAdmins,
      branchCodes: fakeBranchCodes,
    });

    expect(result).toEqual({
      unverifiedMasters: 2,
      staffMissingApproval: 1,
      branchMismatch: 3,
      adminsMissingSuperAdminField: 1,
      adminsSuperAdminTrue: 1,
      withdrawnByStatus: 1,
      withdrawnByFlag: 1,
      usersWithServiceCredits: 2,
      companiesWithServiceCredits: 1,
      branchCodesTotal: 2,
    });

    // 반환 객체의 모든 값이 number 타입인지 단언
    for (const [key, val] of Object.entries(result)) {
      expect(typeof val, `Key ${key} should have number value`).toBe('number');
    }
  });

  it('변형 1: 모든 배열이 빈 경우 0으로 안전하게 반환', () => {
    const result = computeCensus({
      users: [],
      companies: [],
      admins: [],
      branchCodes: [],
    });

    expect(result).toEqual({
      unverifiedMasters: 0,
      staffMissingApproval: 0,
      branchMismatch: 0,
      adminsMissingSuperAdminField: 0,
      adminsSuperAdminTrue: 0,
      withdrawnByStatus: 0,
      withdrawnByFlag: 0,
      usersWithServiceCredits: 0,
      companiesWithServiceCredits: 0,
      branchCodesTotal: 0,
    });
  });

  it('변형 2: 필드가 null 인 문서가 포함되어도 크래시 없이 안전하게 집계', () => {
    const result = computeCensus({
      users: [null, { role: null, branch: null, branch_id: null, is_approved: null }],
      companies: [null, { serviceCredits: null }],
      admins: [null, { superAdmin: null }],
      branchCodes: [null],
    });

    expect(result.unverifiedMasters).toBe(0);
    expect(result.staffMissingApproval).toBe(0);
    expect(result.branchMismatch).toBe(0);
    expect(result.adminsMissingSuperAdminField).toBe(2);
    expect(result.adminsSuperAdminTrue).toBe(0);
    expect(result.companiesWithServiceCredits).toBe(0);
    expect(result.branchCodesTotal).toBe(1);
  });

  it('변형 3: 같은 문서가 두 번 들어온 경우 그대로 두 번 센다 (중복 제거하지 않는다고 명시 단언)', () => {
    const singleUser = { role: 'master', email_verified: false, is_approved: true };
    const result = computeCensus({
      users: [singleUser, singleUser],
      companies: [{ serviceCredits: 100 }, { serviceCredits: 100 }],
      admins: [{ superAdmin: true }, { superAdmin: true }],
      branchCodes: [{ code: 'HQ' }, { code: 'HQ' }],
    });

    expect(result.unverifiedMasters).toBe(2);
    expect(result.companiesWithServiceCredits).toBe(2);
    expect(result.adminsSuperAdminTrue).toBe(2);
    expect(result.branchCodesTotal).toBe(2);
  });
});
