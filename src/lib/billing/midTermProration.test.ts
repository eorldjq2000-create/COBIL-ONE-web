import { describe, it, expect } from 'vitest';
import { computeMidTermCharge, resolvePendingEndDate } from './midTermProration';
import { getSeatPriceKey } from './seatPolicy';

const DAY = 24 * 60 * 60 * 1000;
const mk = (ids: string[], price = 10000) => ids.map((id) => ({ id, price }));
const act = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { status: 'ACTIVE' }]));
const co = (days: number, ids: string[], seats: any = {}, over: any = {}) => ({
  subscriptionStatus: 'ACTIVE', subscription_end_date: new Date(days * DAY), activeModules: act(ids), moduleSeats: seats, ...over,
});
const calc = (c: any, sel: string[], mods: { id: string; price: number }[], o: { seats?: any; seatAmt?: number; cfg?: any } = {}) =>
  computeMidTermCharge({
    companyData: c, selectedModules: Object.fromEntries(sel.map((id) => [id, true])), extraSeats: o.seats ?? {}, modules: mods,
    allowed: new Set(mods.map((m) => m.id)), newSeatAmount: o.seatAmt ?? 0, pricingConfig: o.cfg ?? {}, now: 0,
  });
const ok = (c: any, amount: number, proratedFromMonthly: number) => ({ midTerm: true, amount, endDate: c.subscription_end_date, proratedFromMonthly });

describe('midTermProration', () => {
  const modules = mk(['inventory']).concat([{ id: 'accounting', price: 20000 }, { id: 'manager', price: 50000 }]);
  const AB = [{ id: 'modA', price: 10000 }, { id: 'modB', price: 30000 }];

  it('(a) 남은 15일·delta 30000 → 15000', () => {
    const c = co(15, ['modA'], { modA: { extra: 0 } });
    expect(calc(c, ['modA', 'modB'], AB)).toEqual(ok(c, 15000, 40000));
  });

  it('(b) ACTIVE 아님 → midTerm false', () => {
    const c = co(15, ['inventory'], undefined, { subscriptionStatus: 'INACTIVE' });
    expect(calc(c, ['inventory', 'accounting'], modules)).toEqual({ midTerm: false });
  });

  it('(c) 같은 구성 → false', () => {
    const c = co(15, ['inventory'], { inventory: { extra: 0 } });
    expect(calc(c, ['inventory'], modules)).toEqual({ midTerm: false });
  });

  it('(d) 남은 0.5일 → false', () => {
    const c = co(0.5, ['inventory'], { inventory: { extra: 0 } });
    expect(calc(c, ['inventory', 'accounting'], modules)).toEqual({ midTerm: false });
  });

  it('(e) delta <= 0 → MIDTERM_DOWNGRADE', () => {
    const c = co(15, ['modA'], { modA: { extra: 0 } });
    expect(calc(c, ['modB'], [{ id: 'modA', price: 40000 }, { id: 'modB', price: 10000 }])).toEqual({ midTerm: true, error: 'MIDTERM_DOWNGRADE' });
  });

  it('(f) 결과가 100 미만이면 100', () => {
    const c = co(15, ['modA'], { modA: { extra: 0 } });
    expect(calc(c, ['modA', 'modB'], [{ id: 'modA', price: 10000 }, { id: 'modB', price: 100 }])).toEqual(ok(c, 100, 10100));
  });

  it('(g) 남은 45일이면 상한 없이 delta × 1.5', () => {
    const c = co(45, ['modA'], { modA: { extra: 0 } });
    expect(calc(c, ['modA', 'modB'], AB)).toEqual(ok(c, 45000, 40000));
  });

  it('(h) 좌석만 1개 추가(모듈 동일) → 좌석 단가×남은비율', () => {
    const c = co(15, ['inventory'], { inventory: { extra: 0 } });
    expect(calc(c, ['inventory'], modules, { seats: { inventory: 1 }, seatAmt: 5000 })).toEqual(ok(c, 2500, 15000));
  });

  it('(j) extraUnitPrice 없으면 getSeatPriceKey(scm) 단가로 기존 좌석 월액 계산', () => {
    const c = co(15, ['scm'], { scm: { extra: 2 } });
    const res = calc(c, ['scm'], mk(['scm']), { seats: { scm: 3 }, seatAmt: 21000, cfg: { [getSeatPriceKey('scm')]: 7000 } });
    expect(res).toEqual(ok(c, 3500, 31000));
  });

  describe('ADDON-1: 연동 부가 옵션 중도 가입 및 계좌 수 증축 일할', () => {
    it('남은 15일·홈택스 옵션(월 40000원) 중도 추가 → 20000원 일할', () => {
      const c = co(15, ['core']);
      const res = computeMidTermCharge({
        companyData: c,
        selectedModules: { core: true, addon_hometax: true },
        extraSeats: {},
        modules: mk(['core']),
        allowed: new Set(['core']),
        newSeatAmount: 0,
        pricingConfig: { addon_hometax_monthly: 40000 },
        now: 0,
      });
      expect(res).toEqual(ok(c, 20000, 50000)); // 10000(core) + 40000(hometax), delta 40000 * 0.5 = 20000
    });

    it('남은 15일·은행 계좌 1개(7000)에서 3개(21000)로 증축 → delta 14000 * 0.5 = 7000원 일할', () => {
      const c = {
        ...co(15, ['core']),
        activeModules: {
          core: { status: 'ACTIVE' },
          addon_bank: { status: 'ACTIVE', qty: 1 },
        },
      };
      const res = computeMidTermCharge({
        companyData: c,
        selectedModules: { core: true, addon_bank: 3 },
        extraSeats: {},
        modules: mk(['core']),
        allowed: new Set(['core']),
        newSeatAmount: 0,
        pricingConfig: { addon_bank_monthly_per_account: 7000 },
        now: 0,
      });
      expect(res).toEqual(ok(c, 7000, 31000)); // old = 10000 + 7000, new = 10000 + 21000, delta 14000 * 0.5
    });

    it('연동 옵션 해지 또는 계좌 축소 시도 → MIDTERM_DOWNGRADE', () => {
      const c = {
        ...co(15, ['core']),
        activeModules: {
          core: { status: 'ACTIVE' },
          addon_bank: { status: 'ACTIVE', qty: 3 },
        },
      };
      const res = computeMidTermCharge({
        companyData: c,
        selectedModules: { core: true, addon_bank: 1 },
        extraSeats: {},
        modules: mk(['core']),
        allowed: new Set(['core']),
        newSeatAmount: 0,
        pricingConfig: { addon_bank_monthly_per_account: 7000 },
        now: 0,
      });
      expect(res).toEqual({ midTerm: true, error: 'MIDTERM_DOWNGRADE' });
    });
  });

  describe('3차 정정: 상한 없음·구성 비교·현재 단가', () => {
    const ALL8 = ['core', 'scm', 'production', 'sales', 'finance', 'hr', 'approval', 'qms'];

    it('(a) 남은 120일·core 단독 → 8모듈: ratio 4 그대로 반영', () => {
      const c = co(120, ['core'], { core: { extra: 0 } });
      expect(calc(c, ALL8, mk(ALL8))).toEqual(ok(c, 200000, 60000));
    });

    it('(b) 5모듈 → +approval(6모듈 25% 할인으로 delta<0) → 409 아님, amount 100', () => {
      const five = ['finance', 'production', 'qms', 'scm', 'sales'];
      const c = co(15, five);
      expect(calc(c, [...five, 'approval'], [...mk(five), { id: 'approval', price: 8000 }])).toEqual(ok(c, 100, 43500));
    });

    it('(c) scm 기존 extra 10(extraUnitPrice 3000)·현재가 5000·11석·남은 15일 → 2500', () => {
      const c = co(15, ['scm'], { scm: { extra: 10, extraUnitPrice: 3000 } });
      const res = calc(c, ['scm'], mk(['scm']), { seats: { scm: 11 }, seatAmt: 55000, cfg: { [getSeatPriceKey('scm')]: 5000 } });
      expect(res).toEqual(ok(c, 2500, 65000));
    });

    it('(d) 모듈 1개 추가하면서 다른 모듈 좌석 1 감소 → MIDTERM_DOWNGRADE', () => {
      const c = co(15, ['core', 'scm'], { scm: { extra: 2 } });
      const res = calc(c, ['core', 'scm', 'sales'], mk(['core', 'scm', 'sales']), { seats: { scm: 1 }, seatAmt: 5000, cfg: { [getSeatPriceKey('scm')]: 5000 } });
      expect(res).toEqual({ midTerm: true, error: 'MIDTERM_DOWNGRADE' });
    });

    it("(e) 카탈로그 밖 키 'legacy_x' ACTIVE + 카탈로그 구성 동일 → midTerm false", () => {
      const c = co(15, ['core', 'legacy_x']);
      expect(calc(c, ['core'], mk(['core', 'scm']))).toEqual({ midTerm: false });
    });

    it("(f) subscription_end_date 'not-a-date' → midTerm false", () => {
      const c = co(15, ['core'], {}, { subscription_end_date: 'not-a-date' });
      expect(calc(c, ['core', 'scm'], mk(['core', 'scm']))).toEqual({ midTerm: false });
    });
  });

  describe('resolvePendingEndDate', () => {
    it('(i) resolvePendingEndDate: mid_term 없음·과거 날짜·잘못된 문자열 → null, 정상 → Date', () => {
      const now = 1000;
      expect(resolvePendingEndDate(null, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: false }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: new Date(now - 1000).toISOString() }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: 'invalid-date' }, now)).toBeNull();

      const future = new Date(now + 10000);
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: future.toISOString() }, now)).toEqual(future);
    });
  });
});
