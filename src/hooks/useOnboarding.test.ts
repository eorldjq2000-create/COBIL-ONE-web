import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  isUserEligible,
  calculateOptimisticStepUpdate,
  calculateOptimisticDismiss,
  useOnboarding,
} from './useOnboarding';
import type { OnboardingComputationResult } from '@/lib/onboarding/steps';

let mockUser: { role?: string } | null = null;
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: mockUser }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ lang: 'ko', t: (k: string) => k }),
}));
vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn(),
}));

describe('useOnboarding', () => {
  describe('isUserEligible', () => {
    it('대표(master) 및 관리자(admin)만 자격을 부여한다', () => {
      expect(isUserEligible('master')).toBe(true);
      expect(isUserEligible('admin')).toBe(true);
      expect(isUserEligible('staff')).toBe(false);
      expect(isUserEligible('personal')).toBe(false);
      expect(isUserEligible(null)).toBe(false);
      expect(isUserEligible(undefined)).toBe(false);
    });
  });

  describe('calculateOptimisticStepUpdate', () => {
    const baseData: OnboardingComputationResult = {
      visible: true,
      reason: null,
      remaining: 2,
      dismissed: false,
      steps: [
        {
          id: 'warehouse',
          state: 'todo',
          source: null,
          module: 'core',
          href: '/ko/warehouse',
          titleKey: 'onboarding.step.warehouse.title',
          descKey: 'onboarding.step.warehouse.desc',
        },
        {
          id: 'items',
          state: 'todo',
          source: null,
          module: 'core',
          href: '/ko/warehouse',
          titleKey: 'onboarding.step.items.title',
          descKey: 'onboarding.step.items.desc',
        },
      ],
    };

    it('prev가 null이면 null을 안전하게 반환한다', () => {
      expect(calculateOptimisticStepUpdate(null, 'warehouse', 'skipped', null)).toBeNull();
    });

    it('단계 상태를 갱신하고 remaining 수를 감소시킨다', () => {
      const updated = calculateOptimisticStepUpdate(baseData, 'warehouse', 'skipped', null);
      expect(updated).not.toBeNull();
      expect(updated?.remaining).toBe(1);
      expect(updated?.visible).toBe(true);
      expect(updated?.steps.find((s) => s.id === 'warehouse')?.state).toBe('skipped');
      expect(updated?.steps.find((s) => s.id === 'items')?.state).toBe('todo');
    });

    it('모든 단계가 완료되거나 건너뛰어지면 visible: false 및 COMPLETED 로 전환한다', () => {
      const step1 = calculateOptimisticStepUpdate(baseData, 'warehouse', 'done', 'manual');
      const step2 = calculateOptimisticStepUpdate(step1, 'items', 'skipped', null);

      expect(step2?.remaining).toBe(0);
      expect(step2?.visible).toBe(false);
      expect(step2?.reason).toBe('COMPLETED');
    });

    it('건너뛴 단계를 unskip하면 다시 todo로 변경되고 remaining이 증가한다', () => {
      const skipped = calculateOptimisticStepUpdate(baseData, 'warehouse', 'skipped', null);
      expect(skipped?.remaining).toBe(1);

      const unskipped = calculateOptimisticStepUpdate(skipped, 'warehouse', 'todo', null);
      expect(unskipped?.remaining).toBe(2);
      expect(unskipped?.steps.find((s) => s.id === 'warehouse')?.state).toBe('todo');
    });
  });

  describe('calculateOptimisticDismiss', () => {
    it('prev가 null이면 null을 반환한다', () => {
      expect(calculateOptimisticDismiss(null)).toBeNull();
    });

    it('카드를 즉시 숨김(visible: false, dismissed: true, DISMISSED) 처리한다', () => {
      const data: OnboardingComputationResult = {
        visible: true,
        reason: null,
        remaining: 1,
        dismissed: false,
        steps: [],
      };
      const dismissed = calculateOptimisticDismiss(data);
      expect(dismissed?.visible).toBe(false);
      expect(dismissed?.dismissed).toBe(true);
      expect(dismissed?.reason).toBe('DISMISSED');
    });
  });

  describe('useOnboarding hook execution in React', () => {
    it('직원(staff) 계정 렌더 시 isEligible이 false이고 data가 null이다', () => {
      mockUser = { role: 'staff' };
      let hookResult: ReturnType<typeof useOnboarding> | undefined;
      function TestStaff() {
        hookResult = useOnboarding();
        return null;
      }
      renderToStaticMarkup(React.createElement(TestStaff));

      if (!hookResult) throw new Error('Hook not executed');
      expect(hookResult.isEligible).toBe(false);
      expect(hookResult.data).toBeNull();
      expect(typeof hookResult.skipStep).toBe('function');
      expect(typeof hookResult.unskipStep).toBe('function');
      expect(typeof hookResult.doneStep).toBe('function');
      expect(typeof hookResult.dismiss).toBe('function');
      expect(typeof hookResult.reopen).toBe('function');
    });

    it('대표(master) 계정 렌더 시 isEligible이 true이다', () => {
      mockUser = { role: 'master' };
      let hookResult: ReturnType<typeof useOnboarding> | undefined;
      function TestMaster() {
        hookResult = useOnboarding();
        return null;
      }
      renderToStaticMarkup(React.createElement(TestMaster));

      if (!hookResult) throw new Error('Hook not executed');
      expect(hookResult.isEligible).toBe(true);
    });
  });
});
