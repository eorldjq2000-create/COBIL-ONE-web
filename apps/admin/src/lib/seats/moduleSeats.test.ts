import { describe, it, expect } from 'vitest';
import { tallyUsage, includedOf, extraOf, subscribedModules } from './moduleSeats';

const NOW = Date.parse('2026-10-03T00:00:00Z');
const SUB = ['core', 'sales'];

describe('tallyUsage golden cases (MY-DB seatPolicy 와 같은 규칙)', () => {
  it('1. moduleAccess 필드 없음 = 구독 모듈 전부 사용', () => {
    const used = tallyUsage([{}, {}], [], SUB, NOW);
    expect(used.core).toBe(2);
    expect(used.sales).toBe(2);
    expect(used.hr).toBe(0);
  });

  it('2. moduleAccess 배열이면 포함된 모듈만', () => {
    const used = tallyUsage([{ moduleAccess: ['sales'] }, { moduleAccess: [] }], [], SUB, NOW);
    expect(used.sales).toBe(1);
    expect(used.core).toBe(0);
  });

  it('3. 유효 대기 초대: module_access 있으면 그 모듈, 없으면 구독 전부, 만료·비PENDING 제외', () => {
    const invites = [
      { status: 'PENDING', module_access: ['sales'], expires_at: NOW + 1000 },
      { status: 'PENDING' },
      { status: 'PENDING', module_access: ['sales'], expires_at: NOW - 1 },
      { status: 'ACCEPTED', module_access: ['sales'] },
    ];
    const used = tallyUsage([], invites, SUB, NOW);
    expect(used.sales).toBe(2);
    expect(used.core).toBe(1);
  });

  it('4. 탈퇴 사용자 제외', () => {
    const users = [{ status: 'WITHDRAWN' }, { is_withdrawn: true }, { moduleAccess: ['core'] }];
    expect(tallyUsage(users, [], SUB, NOW).core).toBe(1);
  });

  it('5. 정원 = 포함(가격 문서, 없으면 5) + extra', () => {
    expect(includedOf({ seatIncludedSales: 3 }, 'sales') + extraOf({ moduleSeats: { sales: { extra: 4 } } }, 'sales')).toBe(7);
    expect(includedOf({}, 'hr')).toBe(5);
    expect(extraOf({}, 'hr')).toBe(0);
    expect(subscribedModules({ activeModules: { sales: { status: 'ACTIVE' }, hr: { status: 'EXPIRED' } } })).toEqual(['sales']);
  });
});
