import { describe, expect, it } from 'vitest';
import { buildActiveModules } from './activateModules';

describe('buildActiveModules', () => {
  const fixedNowIso = '2026-10-02T03:00:00.000Z';

  it('selectedModules가 undefined이면 빈 객체를 반환한다', () => {
    const result = buildActiveModules(undefined, fixedNowIso);
    expect(result).toEqual({});
  });

  it('selectedModules가 빈 객체이면 빈 객체를 반환한다', () => {
    const result = buildActiveModules({}, fixedNowIso);
    expect(result).toEqual({});
  });

  it('truthy인 모듈만 ACTIVE 상태와 nowIso 타임스탬프로 매핑한다', () => {
    const selected = {
      core: true,
      scm: true,
      finance: false,
      sales: null,
      hr: undefined,
    };
    const result = buildActiveModules(selected, fixedNowIso);
    expect(result).toEqual({
      core: { status: 'ACTIVE', activated_at: fixedNowIso },
      scm: { status: 'ACTIVE', activated_at: fixedNowIso },
    });
  });

  it('모든 값이 truthy이면 전체 모듈이 ACTIVE 상태로 포함된다', () => {
    const selected = {
      production: true,
      approval: true,
    };
    const result = buildActiveModules(selected, fixedNowIso);
    expect(result).toEqual({
      production: { status: 'ACTIVE', activated_at: fixedNowIso },
      approval: { status: 'ACTIVE', activated_at: fixedNowIso },
    });
  });
});
