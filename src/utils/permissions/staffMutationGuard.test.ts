import { describe, expect, it } from 'vitest';
import { guardStaffMutation } from './staffMutationGuard';

describe('staffMutationGuard unit tests', () => {
  it('비master 본인 rank 변경 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'user-1', role: 'staff', rank: '부장' },
      target: { uid: 'user-1', rank: '부장' }, updates: { rank: '대리' },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });

  it('본인 custom_permissions 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'user-1', role: 'staff', rank: '부장' },
      target: { uid: 'user-1', rank: '부장' }, updates: { custom_permissions: { canViewHR: true } },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });

  it('본인 is_approved 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'user-1', role: 'staff', rank: '부장' },
      target: { uid: 'user-1', rank: '부장' }, updates: { is_approved: true },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '본인의 직급·권한·승인 상태는 수정할 수 없습니다.' });
  });

  it('동급 대상 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'mgr-2', rank: '부장' }, updates: { rank: '대리' },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });

  it('상급 대상 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'dir-1', rank: '이사' }, updates: { custom_permissions: { canViewHR: true } },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '동급 또는 상급자의 직급·권한은 수정할 수 없습니다.' });
  });

  it('새 직급 = 본인 직급 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '부장' },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '본인 직급 이상으로 올릴 수 없습니다.' });
  });

  it('새 직급 \'고문\' 400', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { rank: '고문' },
    });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });

  it('새 직급 null 400', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { rank: null as any },
    });
    expect(res).toEqual({ ok: false, status: 400, error: '알 수 없는 직급입니다.' });
  });

  it('새 직급 배열 400', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { rank: ['대리'] as any },
    });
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
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '과장' }, updates: { rank: '대리' },
    });
    expect(res).toEqual({ ok: true });
  });

  it('부장이 canViewAllPayroll 새로 부여 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원', custom_permissions: {} },
      updates: { custom_permissions: { canViewAllPayroll: true } },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '이 권한은 대표(master)만 부여할 수 있습니다.' });
  });

  it('master 가 부여 ok', () => {
    const res = guardStaffMutation({
      caller: { uid: 'ceo-1', role: 'master', rank: '대표' },
      target: { uid: 'staff-1', rank: '사원', custom_permissions: {} },
      updates: { custom_permissions: { canViewAllPayroll: true } },
    });
    expect(res).toEqual({ ok: true });
  });

  it('이미 true 인 canViewAllPayroll 재전송 ok', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원', custom_permissions: { canViewAllPayroll: true } },
      updates: { custom_permissions: { canViewAllPayroll: true } },
    });
    expect(res).toEqual({ ok: true });
  });

  it('부장이 canViewEvaluations 부여 403', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원', custom_permissions: {} },
      updates: { custom_permissions: { canViewEvaluations: true } },
    });
    expect(res).toEqual({ ok: false, status: 403, error: '이 권한은 이사 이상만 부여할 수 있습니다.' });
  });

  it('이사가 부여 ok', () => {
    const res = guardStaffMutation({
      caller: { uid: 'dir-1', role: 'staff', rank: '이사' },
      target: { uid: 'staff-1', rank: '사원', custom_permissions: {} },
      updates: { custom_permissions: { canViewEvaluations: true } },
    });
    expect(res).toEqual({ ok: true });
  });

  it('custom_permissions 배열 400', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: ['canViewHR'] as any },
    });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });

  it('값 문자열 "true" 400', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { custom_permissions: { canViewHR: 'true' as any } },
    });
    expect(res).toEqual({ ok: false, status: 400, error: '권한 값 형식이 올바르지 않습니다.' });
  });

  it('master 본인 수정 ok', () => {
    const res = guardStaffMutation({
      caller: { uid: 'ceo-1', role: 'master', rank: '대표' },
      target: { uid: 'ceo-1', rank: '대표' },
      updates: { rank: '대표', is_approved: true, custom_permissions: { canViewAllPayroll: true } },
    });
    expect(res).toEqual({ ok: true });
  });

  it('퇴직자 전환(updates 에 rank 없음, work_type \'퇴직자\')은 가드 ok', () => {
    const res = guardStaffMutation({
      caller: { uid: 'mgr-1', role: 'staff', rank: '부장' },
      target: { uid: 'staff-1', rank: '사원' }, updates: { work_type: '퇴직자' },
    });
    expect(res).toEqual({ ok: true });
  });
});
