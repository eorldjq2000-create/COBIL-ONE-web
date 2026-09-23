import { describe, expect, it } from 'vitest';
import { evaluateAccess } from './authGate';

describe('evaluateAccess', () => {
  it('blocked: is_blocked === true 이면 403 ACCOUNT_BLOCKED 반환', () => {
    const result = evaluateAccess({ is_blocked: true });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'ACCOUNT_BLOCKED',
    });
  });

  it('withdrawn (is_withdrawn): is_withdrawn === true 이면 403 ACCOUNT_WITHDRAWN 반환', () => {
    const result = evaluateAccess({ is_withdrawn: true });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'ACCOUNT_WITHDRAWN',
    });
  });

  it('withdrawn (status): status === "WITHDRAWN" 이면 403 ACCOUNT_WITHDRAWN 반환', () => {
    const result = evaluateAccess({ status: 'WITHDRAWN' });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'ACCOUNT_WITHDRAWN',
    });
  });

  it('pending: role !== "master" 이고 is_approved === false 이면 403 APPROVAL_PENDING 반환', () => {
    const result = evaluateAccess({ role: 'staff', is_approved: false });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'APPROVAL_PENDING',
    });
  });

  it('master: is_approved 필드가 없어도 master 역할은 통과', () => {
    const result = evaluateAccess({ role: 'master' });
    expect(result).toEqual({ ok: true });
  });

  it('staff: is_approved === true 인 직원은 통과', () => {
    const result = evaluateAccess({ role: 'staff', is_approved: true });
    expect(result).toEqual({ ok: true });
  });

  it('staff: is_approved 필드가 없는 사용자 통과 (1단계 규칙 고정)', () => {
    const result = evaluateAccess({ role: 'staff' });
    expect(result).toEqual({ ok: true });
  });

  it('변형: allowPending 옵션이 true 이면 is_approved === false 사용자도 통과', () => {
    const result = evaluateAccess(
      { role: 'staff', is_approved: false },
      { allowPending: true }
    );
    expect(result).toEqual({ ok: true });
  });

  it('변형: allowWithdrawn 옵션이 true 이면 탈퇴 사용자도 통과', () => {
    const result1 = evaluateAccess({ is_withdrawn: true }, { allowWithdrawn: true });
    expect(result1).toEqual({ ok: true });

    const result2 = evaluateAccess({ status: 'WITHDRAWN' }, { allowWithdrawn: true });
    expect(result2).toEqual({ ok: true });
  });

  it('변형: is_blocked: "true" (문자열) 은 엄격 비교로 인해 차단되지 않고 통과', () => {
    const result = evaluateAccess({ is_blocked: 'true' });
    expect(result).toEqual({ ok: true });
  });

  it('변형: master 역할이면 is_approved === false 여도 통과', () => {
    const result = evaluateAccess({ role: 'master', is_approved: false });
    expect(result).toEqual({ ok: true });
  });

  it('우선순위: blocked 가 withdrawn 및 pending 보다 우선 검사됨', () => {
    const result = evaluateAccess({
      is_blocked: true,
      is_withdrawn: true,
      role: 'staff',
      is_approved: false,
    });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'ACCOUNT_BLOCKED',
    });
  });

  it('우선순위: withdrawn 이 pending 보다 우선 검사됨', () => {
    const result = evaluateAccess({
      is_withdrawn: true,
      role: 'staff',
      is_approved: false,
    });
    expect(result).toEqual({
      ok: false,
      status: 403,
      code: 'ACCOUNT_WITHDRAWN',
    });
  });
});
