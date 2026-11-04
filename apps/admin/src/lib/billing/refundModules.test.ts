import { describe, it, expect } from 'vitest';
import {
  resolveRefundModules,
  planModuleRevocation,
  buildModuleRefundUpdates,
} from './refundModules';

describe('refundModules pure functions', () => {
  describe('resolveRefundModules', () => {
    it('1. purchased_modules 우선: pending이 있어도 payment.purchased_modules 사용', () => {
      const payment = { purchased_modules: ['finance', 'sales'] };
      const pending = { selectedModules: { hr: true, production: true } };
      const res = resolveRefundModules(payment, pending);
      expect(res).toEqual(['finance', 'sales']);
    });

    it('2. purchased_modules 유효 id 필터링 및 중복 제거', () => {
      const payment = { purchased_modules: ['finance', 'invalid_mod', 'finance', 'scm'] };
      const res = resolveRefundModules(payment);
      expect(res).toEqual(['finance', 'scm']);
    });

    it('3. pending 폴백: payment에 purchased_modules 없으면 pending.selectedModules 참인 키 사용', () => {
      const payment = { plan_type: 'CUSTOM_MODULES' };
      const pending = {
        selectedModules: {
          core: true,
          finance: true,
          sales: false,
          unknown: true,
        },
      };
      const res = resolveRefundModules(payment, pending);
      expect(res).toEqual(['core', 'finance']);
    });

    it('4. 둘 다 없음 -> null (옛 정원제 결제 등)', () => {
      expect(resolveRefundModules(null, null)).toBeNull();
      expect(resolveRefundModules({ plan_type: 'COMPANY_10' }, null)).toBeNull();
      expect(resolveRefundModules({ purchased_modules: [] }, { selectedModules: {} })).toBeNull();
      expect(
        resolveRefundModules(
          { purchased_modules: ['unknown'] },
          { selectedModules: { sales: false } }
        )
      ).toBeNull();
    });
  });

  describe('planModuleRevocation', () => {
    it('1. finance 만 환불·sales 남음 → finance 만 회수, expire false', () => {
      const activeModules = {
        finance: { status: 'ACTIVE' },
        sales: { status: 'ACTIVE' },
      };
      const plan = planModuleRevocation(activeModules, ['finance']);
      expect(plan.revokedModules).toEqual(['finance']);
      expect(plan.remainingActiveCount).toBe(1);
      expect(plan.expireSubscription).toBe(false);
    });

    it('2. 마지막 모듈 환불 → expire true', () => {
      const activeModules = {
        finance: { status: 'ACTIVE' },
        sales: { status: 'EXPIRED' },
      };
      const plan = planModuleRevocation(activeModules, ['finance']);
      expect(plan.revokedModules).toEqual(['finance']);
      expect(plan.remainingActiveCount).toBe(0);
      expect(plan.expireSubscription).toBe(true);
    });

    it('3. core 포함 → 전체 회수, expire true', () => {
      const activeModules = {
        core: { status: 'ACTIVE' },
        sales: { status: 'ACTIVE' },
        scm: { status: 'TRIAL' },
        hr: { status: 'REFUNDED' },
      };
      const plan = planModuleRevocation(activeModules, ['core']);
      expect(plan.revokedModules).toEqual(expect.arrayContaining(['core', 'sales', 'scm']));
      expect(plan.revokedModules).not.toContain('hr');
      expect(plan.remainingActiveCount).toBe(0);
      expect(plan.expireSubscription).toBe(true);
    });

    it('4. core 포함 + 타 모듈 함께 요청 시 전체 회수', () => {
      const activeModules = {
        core: { status: 'ACTIVE' },
        finance: { status: 'ACTIVE' },
      };
      const plan = planModuleRevocation(activeModules, ['core', 'finance']);
      expect(plan.revokedModules).toEqual(expect.arrayContaining(['core', 'finance']));
      expect(plan.remainingActiveCount).toBe(0);
      expect(plan.expireSubscription).toBe(true);
    });

    it('5. activeModules가 null/undefined일 때 안전하게 단일 모듈 회수 및 expire true', () => {
      const plan = planModuleRevocation(null, ['finance']);
      expect(plan.revokedModules).toEqual(['finance']);
      expect(plan.remainingActiveCount).toBe(0);
      expect(plan.expireSubscription).toBe(true);
    });
  });

  describe('buildModuleRefundUpdates', () => {
    it('expireSubscription이 false이면 subscriptionStatus 제외하고 모듈 필드 업데이트', () => {
      const updates = buildModuleRefundUpdates(['finance'], 'pay_001', 'MOCK_TS', false);
      expect(updates).toEqual({
        updated_at: 'MOCK_TS',
        'activeModules.finance.status': 'REFUNDED',
        'activeModules.finance.refunded_at': 'MOCK_TS',
        'activeModules.finance.refund_payment_id': 'pay_001',
      });
      expect(updates.subscriptionStatus).toBeUndefined();
    });

    it('expireSubscription이 true이면 subscriptionStatus: EXPIRED 포함', () => {
      const updates = buildModuleRefundUpdates(['core', 'sales'], 'pay_002', 'MOCK_TS', true);
      expect(updates['activeModules.core.status']).toBe('REFUNDED');
      expect(updates['activeModules.sales.status']).toBe('REFUNDED');
      expect(updates.subscriptionStatus).toBe('EXPIRED');
    });
  });
});
