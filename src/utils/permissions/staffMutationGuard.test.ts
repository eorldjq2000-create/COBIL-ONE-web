import { describe, expect, it } from 'vitest';
import { guardStaffMutation } from './staffMutationGuard';

describe('staffMutationGuard unit tests', () => {
  it('비master 본인 rank 변경 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'user-1', role: 'staff', rank: '부장' }, target: { uid: 'user-1', rank: '부장' }, updates: { rank: '대리' } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });
  it('본인 custom_permissions 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'user-1', role: 'staff', rank: '부장' }, target: { uid: 'user-1', rank: '부장' }, updates: { custom_permissions: { canViewHR: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });
  it('본인 is_approved 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'user-1', role: 'staff', rank: '부장' }, target: { uid: 'user-1', rank: '부장' }, updates: { is_approved: true } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });
  it('동급 대상 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'mgr-2', rank: '부장' }, updates: { rank: '대리' } });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });
  it('상급 대상 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'dir-1', rank: '이사' }, updates: { custom_permissions: { canViewHR: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });
  it('새 직급 = 본인 직급 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '부장' } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인 직급 이상으로 올릴 수 없습니다.' });
  });
  it('새 직급 \'고문\' 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '고문' } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 null 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: null as any } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 배열 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: ['대리'] as any } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 "constructor" 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: 'constructor' } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 "toString" 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: 'toString' } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 "__proto__" 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '__proto__' } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('새 직급 "hasOwnProperty" 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: 'hasOwnProperty' } });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });
  it('caller 직급이 "constructor" 인 비master 가 사원 대상 직급 변경 시 사원 가중치로 취급되어 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'user-1', role: 'staff', rank: 'constructor' }, target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '대리' } });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });
  it('부장이 과장→대리 변경 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '과장' }, updates: { rank: '대리' } });
    expect(res).toEqual({ ok: true });
  });
  it('부장이 canViewAllPayroll 새로 부여 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewAllPayroll: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '이 권한은 대표(master)만 부여할 수 있습니다.' });
  });
  it('master 가 부여 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'ceo-1', role: 'master', rank: '대표' }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewAllPayroll: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('이미 true 인 canViewAllPayroll 재전송 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원', custom_permissions: { canViewAllPayroll: true } }, updates: { custom_permissions: { canViewAllPayroll: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('부장이 canViewEvaluations 부여 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewEvaluations: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '이 권한은 이사 이상만 부여할 수 있습니다.' });
  });
  it('이사가 부여 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'dir-1', role: 'staff', rank: '이사' }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewEvaluations: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('custom_permissions 배열 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: ['canViewHR'] as any } });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });
  it('값 문자열 "true" 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: { canViewHR: 'true' as any } } });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });
  it('master 본인 수정 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'ceo-1', role: 'master', rank: '대표' }, target: { uid: 'ceo-1', rank: '대표' }, updates: { rank: '대표', is_approved: true, custom_permissions: { canViewAllPayroll: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('퇴직자 전환(updates 에 rank 없음, work_type \'퇴직자\')은 가드 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원' }, updates: { work_type: '퇴직자' } });
    expect(res).toEqual({ ok: true });
  });
  it('부장(canViewHR 만 보유)이 사원에게 canWriteFinance 부여 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: { canViewHR: true } }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canWriteFinance: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인에게 없는 권한은 부여할 수 없습니다.' });
  });
  it('canViewSales 부여 ok(본인 보유)', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: { canViewSales: true } }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewSales: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('canViewFinance 부여 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: { canViewSales: true } }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewFinance: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인에게 없는 권한은 부여할 수 없습니다.' });
  });
  it('사원이 이사에게 work_type "퇴직자" 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'staff-1', role: 'staff', rank: '사원' }, target: { uid: 'dir-1', rank: '이사' }, updates: { work_type: '퇴직자' } });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });
  it('사원이 이사 is_approved false 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'staff-1', role: 'staff', rank: '사원' }, target: { uid: 'dir-1', rank: '이사', is_approved: true }, updates: { is_approved: false } });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });
  it('과장이 사원 is_approved true 403(부장 미만)', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '과장' }, target: { uid: 'staff-1', rank: '사원', is_approved: false }, updates: { is_approved: true } });
    expect(res).toEqual({ ok: false, status: 403, error: '직원 승인 상태는 부장급 이상만 변경할 수 있습니다.' });
  });
  it('부장이 사원 승인 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장' }, target: { uid: 'staff-1', rank: '사원', is_approved: false }, updates: { is_approved: true } });
    expect(res).toEqual({ ok: true });
  });
  it('master 가 allowedBranches [\'강남\'] 저장 ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'ceo-1', role: 'master', rank: '대표' }, target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: { allowedBranches: ['강남'] } } });
    expect(res).toEqual({ ok: true });
  });
  it('allowedBranches 숫자 배열 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'ceo-1', role: 'master', rank: '대표' }, target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: { allowedBranches: [123] as any } } });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });
  it('allowedBranches 문자열 51자 400', () => {
    const res = guardStaffMutation({ caller: { uid: 'ceo-1', role: 'master', rank: '대표' }, target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: { allowedBranches: ['a'.repeat(51)] } } });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });
  it('부장(allowedBranches [\'강남\'])이 사원에게 [\'강남\',\'부산\'] 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: { allowedBranches: ['강남'] } }, target: { uid: 'staff-1', rank: '사원', custom_permissions: { allowedBranches: ['강남'] } }, updates: { custom_permissions: { allowedBranches: ['강남', '부산'] } } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인에게 허용되지 않은 지점 권한은 부여할 수 없습니다.' });
  });
  it('[\'강남\'] ok', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: { allowedBranches: ['강남'] } }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { allowedBranches: ['강남'] } } });
    expect(res).toEqual({ ok: true });
  });
  it('본인 work_type 변경 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'user-1', role: 'staff', rank: '부장' }, target: { uid: 'user-1', rank: '부장' }, updates: { work_type: '퇴직자' } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });
  it('대리가 is_approved 없는 하위 사원에게 false 403(부장 미만)', () => {
    const res = guardStaffMutation({ caller: { uid: 'sub-1', role: 'staff', rank: '대리' }, target: { uid: 'staff-1', rank: '사원' }, updates: { is_approved: false } });
    expect(res).toEqual({ ok: false, status: 403, error: '직원 승인 상태는 부장급 이상만 변경할 수 있습니다.' });
  });
  it('대리가 is_approved 없는 하위 사원에게 true 통과(변화 없음)', () => {
    const res = guardStaffMutation({ caller: { uid: 'sub-1', role: 'staff', rank: '대리' }, target: { uid: 'staff-1', rank: '사원' }, updates: { is_approved: true } });
    expect(res).toEqual({ ok: true });
  });
  it('부장(custom 비어 있음, 권한표 없음)이 사원에게 canViewSales 부여 403(유료 모듈 기본 미허용)', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewSales: true } } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인에게 없는 권한은 부여할 수 없습니다.' });
  });
  it('권한표 부장 행 canViewSales true 인 회사면 통과', () => {
    const matrix = { 부장: { canViewSales: true } };
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewSales: true } }, callerMatrix: matrix as any });
    expect(res).toEqual({ ok: true });
  });
  it('부장이 사원에게 canViewWarehouse(기본 모듈) 부여 통과', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canViewWarehouse: true } } });
    expect(res).toEqual({ ok: true });
  });
  it('권한표에 부장 canWriteFinance true 인 회사에서 부장이 사원에게 canWriteFinance 통과', () => {
    const matrix = { 부장: { canWriteFinance: true } };
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: {} }, updates: { custom_permissions: { canWriteFinance: true } }, callerMatrix: matrix as any });
    expect(res).toEqual({ ok: true });
  });
  it('지점장(branch "강남", allowedBranches 없음)이 사원에게 allowedBranches ["강남"] 통과, ["부산"] 403', () => {
    const caller = { uid: 'bm-1', role: 'staff', rank: '지점장', branch: '강남' };
    const target = { uid: 'staff-1', rank: '사원', custom_permissions: {} };
    const okRes = guardStaffMutation({ caller, target, updates: { custom_permissions: { allowedBranches: ['강남'] } } });
    expect(okRes).toEqual({ ok: true });
    const failRes = guardStaffMutation({ caller, target, updates: { custom_permissions: { allowedBranches: ['부산'] } } });
    expect(failRes).toEqual({ ok: false, status: 403, error: '본인에게 허용되지 않은 지점 권한은 부여할 수 없습니다.' });
  });
  it('부장(권한표 없음, 영업 보기 없음)이 사원의 canViewSales false 를 삭제 → 403', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: { canViewSales: false } }, updates: { custom_permissions: {} } });
    expect(res).toEqual({ ok: false, status: 403, error: '본인에게 없는 권한은 부여할 수 없습니다.' });
  });
  it('부장이 사원의 canViewWarehouse false 삭제 → 통과(기본 허용 보유)', () => {
    const res = guardStaffMutation({ caller: { uid: 'mgr-1', role: 'staff', rank: '부장', custom_permissions: {} }, target: { uid: 'staff-1', rank: '사원', custom_permissions: { canViewWarehouse: false } }, updates: { custom_permissions: {} } });
    expect(res).toEqual({ ok: true });
  });
});
