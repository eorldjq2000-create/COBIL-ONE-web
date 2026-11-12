import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ModuleLinksBox } from '../ModuleLinksBox';
import { SubscriptionModuleTab } from '../tabs/SubscriptionModuleTab';

vi.mock('@/lib/apiClient', () => ({
  useApiClient: () => vi.fn(),
}));
vi.mock('../BillingSummaryCard', () => ({
  BillingSummaryCard: () => null,
}));
vi.mock('../CouponInput', () => ({
  CouponInput: () => null,
}));
vi.mock('@/components/billing/AddonSubscriptionCard', () => ({
  AddonSubscriptionCard: () => null,
}));
vi.mock('../ModulePurchaseResult', () => ({
  ModulePurchaseResult: () => null,
}));
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

describe('ModuleLinksBox & SubscriptionModuleTab', () => {
  afterEach(() => {
    cleanup();
  });
  it('B1 shows will-enable and one-more links correctly', () => {
    render(
      <ModuleLinksBox
        owned={['core', 'sales']}
        selected={{ core: true, sales: true, scm: true }}
        t={(k) => k}
      />,
    );
    expect(screen.getByText('함께 쓰면 자동으로 연결돼요')).toBeDefined();

    const willEnable = within(screen.getByTestId('links-will-enable'));
    expect(willEnable.getByText('이번 구매로 켜지는 연결')).toBeDefined();
    expect(willEnable.getByText(/주문→출하 자동 연결/)).toBeDefined();
    expect(willEnable.getByText(/영업 & 구매 사이클/)).toBeDefined();
    expect(willEnable.getByText(/스마트 SCM & 물류/)).toBeDefined();

    const oneMore = within(screen.getByTestId('links-one-more'));
    expect(oneMore.getByText('하나만 더 사면 켜지는 연결')).toBeDefined();
    expect(oneMore.getByText(/출하→매출 전표 자동 연결/)).toBeDefined();
    expect(oneMore.getByText(/스마트 회계 & 세무 모듈을 추가하면/)).toBeDefined();
  });

  it('B2 returns null when no links will enable or one more', () => {
    render(<ModuleLinksBox owned={['core']} selected={{ core: true }} t={(k) => k} />);
    expect(screen.queryByTestId('module-links-box')).toBeNull();
  });

  it('B3 returns one-more without will-enable when all selected are already owned', () => {
    render(
      <ModuleLinksBox
        owned={['core', 'sales', 'scm']}
        selected={{ core: true, sales: true, scm: true }}
        t={(k) => k}
      />,
    );
    expect(screen.queryByTestId('links-will-enable')).toBeNull();
    expect(screen.getByTestId('links-one-more')).toBeDefined();
  });

  it('B4 renders ModuleLinksBox and badges in SubscriptionModuleTab', () => {
    const mods = [
      { id: 'core', name: '기본', nameKey: 'core', desc: '', descKey: 'core', price: 1000, required: true },
      { id: 'sales', name: '영업 & 구매', nameKey: 'sales', desc: '', descKey: 'sales', price: 1000, required: false },
      { id: 'scm', name: 'SCM 물류', nameKey: 'scm', desc: '', descKey: 'scm', price: 1000, required: false },
    ];
    render(
      <SubscriptionModuleTab
        serverRights={{
          modules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } },
        } as any}
        selectedModules={{ core: true, sales: true, scm: true }}
        modules={mods as any}
        onToggleModule={vi.fn()}
        subscriptionTotal={{
          basePrice: 0,
          discountRate: 0,
          discountAmount: 0,
          appliedCredits: 0,
          finalPrice: 0,
          invalid: false,
        }}
        serviceCredits={0}
        agreePenalty={false}
        onAgreePenaltyChange={vi.fn()}
        onSubscribe={vi.fn()}
        formatCurrency={String}
        t={(k) => k}
      />,
    );
    expect(screen.getByTestId('module-links-box')).toBeDefined();

    const salesCard = screen.getByTestId('module-card-sales');
    expect(salesCard.textContent).toContain('사용 중');

    const scmCard = screen.getByTestId('module-card-scm');
    expect(scmCard.textContent).not.toContain('사용 중');

    const coreCard = screen.getByTestId('module-card-core');
    expect(coreCard.textContent).not.toContain('사용 중');
    expect(coreCard.textContent).toContain('필수');
  });
});
