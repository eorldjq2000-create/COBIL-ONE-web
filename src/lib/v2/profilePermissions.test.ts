import { describe, expect, it } from 'vitest';
import { summarizePermissions, isCompanyMaster, profileNeedsMfa } from './profilePermissions';
import { companyProfileSchema } from './profile';

const base = {
  company: { id: 'c0000000-0000-4000-a000-000000000001', code: 'CO', name: '회사', status: 'ACTIVE' },
  member: { id: 'e1000000-0000-4000-a000-000000000001', name: '회원', status: 'ACTIVE' },
  grade: null, employee: null, companyWide: false, branches: [], subscription: null,
  permissions: [], aiTokenBalance: 0, settings: {},
};

describe('v2 권한 → 기존 화면 권한 요약', () => {
  it('권한이 없는 사용자의 모든 기능은 false다', () => {
    const profile = companyProfileSchema.parse(base);
    const result = summarizePermissions(profile);
    expect(Object.entries(result).filter(([key]) => key !== 'allowedBranches').every(([, value]) => value === false)).toBe(true);
    expect(isCompanyMaster(profile)).toBe(false);
    expect(profileNeedsMfa(profile)).toBe(false);
  });
  it('지점의 read HR은 조회만 허용하며 MFA가 필수다', () => {
    const profile = companyProfileSchema.parse({ ...base, permissions: [
      { resource: 'employee', action: 'read', scope: 'BRANCH', scopeId: base.company.id },
    ] });
    expect(summarizePermissions(profile)).toMatchObject({ canViewHR: true, canWriteHR: false, canViewAllPayroll: false, canViewAllBranches: false });
    expect(profileNeedsMfa(profile)).toBe(true);
    expect(isCompanyMaster(profile)).toBe(false);
  });
  it('지점 와일드카드는 회사 관리자가 아니며 전사 급여를 허용하지 않는다', () => {
    const profile = companyProfileSchema.parse({ ...base, permissions: [
      { resource: '*', action: '*', scope: 'BRANCH', scopeId: base.company.id },
    ] });
    expect(summarizePermissions(profile)).toMatchObject({ canViewHR: true, canWriteHR: true, canViewAllPayroll: false, canViewAllBranchFinance: false });
    expect(isCompanyMaster(profile)).toBe(false);
  });
  it('회사 전체 와일드카드만 master에 대응한다', () => {
    const profile = companyProfileSchema.parse({ ...base, permissions: [
      { resource: '*', action: '*', scope: 'COMPANY', scopeId: null },
    ] });
    expect(isCompanyMaster(profile)).toBe(true);
    expect(summarizePermissions(profile)).toMatchObject({ canManagePermissions: true, canViewHR: true, canWriteHR: true, canViewAllPayroll: true });
  });
  it('manage 권한은 같은 자원의 조회와 쓰기를 모두 켠다', () => {
    const profile = companyProfileSchema.parse({
      ...base,
      permissions: [
        { resource: 'employee', action: 'manage', scope: 'COMPANY', scopeId: null },
      ],
    });
    expect(summarizePermissions(profile)).toMatchObject({
      canViewHR: true,
      canWriteHR: true,
      canManageEmployeeId: true,
      canViewFinance: false,
    });
    expect(isCompanyMaster(profile)).toBe(false);
  });
  it('admin 권한은 모든 행위를 켜지만 회사 주인은 아니다', () => {
    const profile = companyProfileSchema.parse({
      ...base,
      permissions: [
        { resource: 'sales_order', action: 'admin', scope: 'COMPANY', scopeId: null },
      ],
    });
    expect(summarizePermissions(profile)).toMatchObject({
      canViewOrders: true,
      canApproveOrders: true,
      canViewSales: true,
      canWriteSales: true,
      canViewHR: false,
    });
    expect(isCompanyMaster(profile)).toBe(false);
  });

  it('견적 조회 권한은 sales_quotation 으로 판정한다', () => {
    const valid = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'sales_quotation', action: 'read', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(valid).canViewSales).toBe(true);

    const legacy = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'quotation', action: 'read', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(legacy).canViewSales).toBe(false);
  });

  it('구매 쓰기 키는 발주 manage 로 켜진다', () => {
    const profile = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'purchase_order', action: 'manage', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(profile)).toMatchObject({
      canWritePurchase: true,
      canWriteLogistics: false,
    });
  });

  it('manage 만으로는 주문 승인이 켜지지 않는다', () => {
    const profile = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'sales_order', action: 'manage', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(profile)).toMatchObject({
      canApproveOrders: false,
      canWriteSales: true,
    });
  });

  it('create·write 만으로는 쓰기가 켜지지 않는다', () => {
    const profile = companyProfileSchema.parse({
      ...base,
      permissions: [
        { resource: 'sales_order', action: 'create', scope: 'COMPANY', scopeId: null },
        { resource: 'journal_entry', action: 'write', scope: 'COMPANY', scopeId: null },
      ],
    });
    expect(summarizePermissions(profile)).toMatchObject({
      canWriteSales: false,
      canWriteFinance: false,
    });
  });

  it('권한 관리는 admin 이상만', () => {
    const manageProfile = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'permission', action: 'manage', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(manageProfile).canManagePermissions).toBe(false);

    const adminProfile = companyProfileSchema.parse({
      ...base,
      permissions: [{ resource: 'permission', action: 'admin', scope: 'COMPANY', scopeId: null }],
    });
    expect(summarizePermissions(adminProfile).canManagePermissions).toBe(true);
  });
});
