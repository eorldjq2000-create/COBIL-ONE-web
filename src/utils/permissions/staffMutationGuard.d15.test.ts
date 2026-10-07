import { describe, it, expect } from 'vitest';
import { guardStaffMutation } from './staffMutationGuard';

describe('D-15 P2 staffMutationGuard unit tests', () => {
  const pmCaller = { uid: 'pm-1', role: 'staff', rank: '부장', branch: 'A', custom_permissions: { canManagePermissions: true, canViewSales: true, canWriteSales: true, allowedBranches: ['A'] } };
  const targetStaff = { uid: 'target-1', role: 'staff', rank: '사원', custom_permissions: {} };

  it('#5 PM: 사원 rank → 부장(본인과 동급) 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { rank: '부장' } }).ok).toBe(false);
  });

  it('#6 PM: 차장(50) 대상 rank → 과장 200', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { uid: 'sub-1', rank: '차장' }, updates: { rank: '과장' } }).ok).toBe(true);
  });

  it('#7 PM: 지점장(80, 상급) 대상 아무 변경 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { uid: 'mgr-1', rank: '지점장' }, updates: { rank: '과장' } }).ok).toBe(false);
  });

  it('#8 PM: 본인 rank·권한 변경 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { uid: pmCaller.uid, rank: '부장' }, updates: { rank: '이사' } }).ok).toBe(false);
  });

  it('#9 PM: 사원에 canViewSales true(보유) 200', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { canViewSales: true } } }).ok).toBe(true);
  });

  it('#10 PM: 사원에 canViewFinance true(미보유) 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { canViewFinance: true } } }).ok).toBe(false);
  });

  it('#11 PM: 사원에 canManagePermissions true 403 (대표 전용)', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { canManagePermissions: true } } }).ok).toBe(false);
  });

  it('#12 PM: 사원에 MASTER_ONLY 키 각각 true 403', () => {
    const keys = ['canViewHR', 'canWriteHR', 'canViewAllBranches', 'canViewAllBranchFinance', 'canViewAllPayroll'];
    for (const k of keys) {
      expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { [k]: true } } }).ok).toBe(false);
    }
  });

  it('#13 PM: 사원의 canViewFinance:false 키 삭제(해제) 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { ...targetStaff, custom_permissions: { canViewFinance: false } }, updates: { custom_permissions: {} } }).ok).toBe(false);
  });

  it('#14 PM: 사원의 canViewHR:false 키 삭제 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { ...targetStaff, custom_permissions: { canViewHR: false } }, updates: { custom_permissions: {} } }).ok).toBe(false);
  });

  it('#15 PM: 사원 allowedBranches에 지점 B 추가 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { allowedBranches: ['A', 'B'] } } }).ok).toBe(false);
  });

  it('#18 PM: 사원의 canViewSales true → false(회수) 200', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { ...targetStaff, custom_permissions: { canViewSales: true } }, updates: { custom_permissions: { canViewSales: false } } }).ok).toBe(true);
  });

  it('#19 M: 사원에 canManagePermissions·canViewHR·canWriteHR 각각 true 200', () => {
    const masterCaller = { uid: 'm-1', role: 'master', rank: '대표' };
    const keys = ['canManagePermissions', 'canViewHR', 'canWriteHR'];
    for (const k of keys) {
      expect(guardStaffMutation({ caller: masterCaller, target: targetStaff, updates: { custom_permissions: { [k]: true } } }).ok).toBe(true);
    }
  });

  it('#24 PM: custom_permissions에 문자열 "true" 400', () => {
    const res = guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { custom_permissions: { canViewSales: 'true' } as any } });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(400);
  });

  it('#60 PM: 대상의 false 키(canWriteHR 등) 제거(해제) 시 각각 403', () => {
    const keys = ['canWriteHR', 'canManagePermissions', 'canViewAllBranches', 'canViewAllPayroll'];
    for (const k of keys) {
      expect(guardStaffMutation({ caller: pmCaller, target: { ...targetStaff, custom_permissions: { [k]: false } }, updates: { custom_permissions: {} } }).ok).toBe(false);
    }
  });

  it('#61 PM: 매트릭스 차장 행 canViewHR true일 때 사원 → 차장 403', () => {
    const matrix = { 차장: { canViewHR: true } } as any;
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { rank: '차장' }, callerMatrix: matrix }).ok).toBe(false);
  });

  it('#62 PM: 매트릭스 차장 행 canViewSales만 true일 때 사원 → 차장 200', () => {
    const matrix = { 차장: { canViewSales: true } } as any;
    expect(guardStaffMutation({ caller: pmCaller, target: targetStaff, updates: { rank: '차장' }, callerMatrix: matrix }).ok).toBe(true);
  });

  it('#63 PM: role admin 또는 role master 대상 수정 시 403', () => {
    expect(guardStaffMutation({ caller: pmCaller, target: { uid: 'ad-1', role: 'admin', is_approved: true }, updates: { is_approved: false } }).ok).toBe(false);
    expect(guardStaffMutation({ caller: pmCaller, target: { uid: 'm-1', role: 'master' }, updates: { rank: '부장' } }).ok).toBe(false);
  });
});
