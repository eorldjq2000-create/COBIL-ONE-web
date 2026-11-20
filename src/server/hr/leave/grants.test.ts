import { describe, expect, it } from 'vitest';
import { computeAllLeaveGrants, type LeaveGrant, type LeaveMode } from '@/lib/hr/leaveEntitlement';
import { employeeGrants, grantHours, leaveWindows } from './grants';

const emp = (hired_on: string, last_day: string | null = null) => ({ hired_on, last_day });
const brief = (gs: LeaveGrant[]) => gs.map((g) => [g.bucket, g.grantDate, grantHours(g)]);

describe('PGR153 grants', () => {
  it('HIRE_DATE: 1년 미만은 월차, 1주년 당일은 연차 120시간, 창은 옛 경로와 같다', () => {
    const before = employeeGrants(emp('2025-03-15'), 'HIRE_DATE', '2025-04-15');
    expect(brief(before)).toEqual([['MONTHLY', '2025-04-15', 8]]);
    expect(leaveWindows('2025-03-15', before, '2025-04-15'))
      .toEqual({ monthly: { from: '2025-03-15', to: '2026-03-14' }, annual: null });
    const at = employeeGrants(emp('2025-03-15'), 'HIRE_DATE', '2026-03-15');
    expect(brief(at)).toEqual([['ANNUAL', '2026-03-15', 120]]);
    expect(leaveWindows('2025-03-15', at, '2026-03-15').annual).toEqual({ from: '2026-03-15', to: '2027-03-14' });
  });

  it('FISCAL_JAN1: 7/1 입사는 다음 해 1/1 에 월차 6건 + 비례 연차 64시간, 연차 창 [1/1, 12/31]', () => {
    const gs = employeeGrants(emp('2025-07-01'), 'FISCAL_JAN1', '2026-01-01');
    expect(gs.filter((g) => g.bucket === 'MONTHLY')).toHaveLength(6);
    expect(gs.filter((g) => g.bucket === 'ANNUAL').map((g) => [g.basis, g.grantDate, g.expireDate, grantHours(g)]))
      .toEqual([['FISCAL_PRORATED', '2026-01-01', '2026-12-31', 64]]);
    expect(leaveWindows('2025-07-01', gs, '2026-01-01'))
      .toEqual({ monthly: { from: '2025-07-01', to: '2026-06-30' }, annual: { from: '2026-01-01', to: '2026-12-31' } });
  });

  it('last_day = 1주년 전날이면 월차 11건·연차 0건, 1주년 당일이면 연차 포함(대법원 2021다227100)', () => {
    const eve = employeeGrants(emp('2025-03-15', '2026-03-14'), 'HIRE_DATE', '2026-03-14');
    expect(eve).toHaveLength(11);
    expect(eve.every((g) => g.bucket === 'MONTHLY')).toBe(true);
    const after = employeeGrants(emp('2025-03-15', '2026-03-14'), 'HIRE_DATE', '2026-03-15');
    expect(after).toEqual([]);
    expect(leaveWindows('2025-03-15', after, '2026-03-15').annual).toBeNull();
    expect(employeeGrants(emp('2025-03-15', '2026-03-15'), 'HIRE_DATE', '2026-03-15').map((g) => g.bucket)).toEqual(['ANNUAL']);
    expect(employeeGrants(emp('2025-03-15', '2025-06-20'), 'HIRE_DATE', '2025-08-01').map((g) => g.grantDate))
      .toEqual(['2025-04-15', '2025-05-15', '2025-06-15']);
  });

  it('모든 부여는 부여일에 목록에 있고 자기 버킷 창에 든다(입사일 1·15·28·29·31일 × 두 모드)', () => {
    for (const mode of ['HIRE_DATE', 'FISCAL_JAN1'] as LeaveMode[]) {
      for (const day of ['01', '15', '28', '29', '31']) {
        const hired = `2024-01-${day}`;
        for (const g of computeAllLeaveGrants({ joinDate: hired, asOf: '2027-12-31', mode })) {
          const list = employeeGrants(emp(hired), mode, g.grantDate);
          expect(list).toContainEqual(g);
          const w = leaveWindows(hired, list, g.grantDate)[g.bucket === 'MONTHLY' ? 'monthly' : 'annual'];
          expect(w?.to).toBe(g.expireDate);
          expect((w?.from ?? '9999-12-31') <= g.grantDate).toBe(true);
        }
      }
    }
  });

  it('OFF 는 부여·연차 창이 없고, hours 가 있으면 시간은 hours', () => {
    const off = employeeGrants(emp('2024-01-01'), 'OFF', '2026-01-01');
    expect(off).toEqual([]);
    expect(leaveWindows('2024-01-01', off, '2026-01-01').annual).toBeNull();
    expect(grantHours({ bucket: 'ANNUAL', days: 15, hours: 100, grantDate: '2026-01-01', expireDate: '2026-12-31', basis: 'ANNIVERSARY' }))
      .toBe(100);
  });
});
