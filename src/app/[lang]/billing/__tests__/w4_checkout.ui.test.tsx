import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { PackageBillingSummary } from '../components/PackageBillingSummary';
import { savePaymentAttempt, getPaymentAttempt, clearPaymentAttempt } from '../components/paymentSession';
import { setAuthProviderForTest } from '@/lib/v2/auth';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isAutoPayReady: false }),
}));

describe('W4 Checkout UI Flow Tests', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    clearPaymentAttempt();
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    clearPaymentAttempt();
    if (restoreAuth) restoreAuth();
  });

  it('1. 동의 미체크 시 결제 버튼이 비활성화된다', () => {
    const handleSubscribe = vi.fn();
    render(
      <PackageBillingSummary
        agreePenalty={false}
        appliedCredits={0}
        basePrice={50000}
        discountAmount={0}
        discountRate={0}
        finalPrice={50000}
        invalid={false}
        isChargingTokens={false}
        onAgreePenaltyChange={vi.fn()}
        onChargeTokens={vi.fn()}
        onSubscribe={handleSubscribe}
        selectedPackage={undefined}
        serviceCredits={0}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
      />
    );
    const btn = screen.getByRole('button', { name: /결제 및 구독 활성화/ });
    expect(btn).toBeDefined();
    expect(btn).toHaveProperty('disabled', true);
  });

  it('2. 결제 세션 작업 키(Idempotency-Key)가 보존되어 중복 결제 시에도 동일 키를 유지한다', () => {
    const testKey = 'test-idemp-uuid-1234';
    savePaymentAttempt({
      idempotencyKey: testKey,
      planVersionId: 'plan-v1',
      quoteTotal: '50000',
      createdAt: Date.now(),
    });

    const saved = getPaymentAttempt();
    expect(saved).toBeDefined();
    expect(saved?.idempotencyKey).toBe(testKey);
    expect(saved?.quoteTotal).toBe('50000');
  });

  it('3. 동의 체크 시 결제 버튼이 활성화되고 클릭 시 구독 핸들러가 호출된다', () => {
    const handleSubscribe = vi.fn();
    render(
      <PackageBillingSummary
        agreePenalty={{ agreed: true, buyer: { is_business: false } }}
        appliedCredits={0}
        basePrice={50000}
        discountAmount={0}
        discountRate={0}
        finalPrice={50000}
        invalid={false}
        isChargingTokens={false}
        onAgreePenaltyChange={vi.fn()}
        onChargeTokens={vi.fn()}
        onSubscribe={handleSubscribe}
        selectedPackage={undefined}
        serviceCredits={0}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
      />
    );
    const btn = screen.getByRole('button', { name: /결제 및 구독 활성화/ });
    expect(btn).toHaveProperty('disabled', false);
    fireEvent.click(btn);
    expect(handleSubscribe).toHaveBeenCalledTimes(1);
  });

  it('4. 가격 정보가 유효하지 않을 때 결제 버튼이 비활성화된다', () => {
    render(
      <PackageBillingSummary
        agreePenalty={{ agreed: true, buyer: { is_business: false } }}
        appliedCredits={0}
        basePrice={0}
        discountAmount={0}
        discountRate={0}
        finalPrice={0}
        invalid={true}
        isChargingTokens={false}
        onAgreePenaltyChange={vi.fn()}
        onChargeTokens={vi.fn()}
        onSubscribe={vi.fn()}
        selectedPackage={undefined}
        serviceCredits={0}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
      />
    );
    const btn = screen.getByRole('button', { name: /결제 및 구독 활성화/ });
    expect(btn).toHaveProperty('disabled', true);
    expect(screen.getByText('가격 정보를 불러오지 못했습니다')).toBeDefined();
  });

  it('5. 중복 클릭 방지: 토큰 충전 진행 중일 때 중복 클릭이 차단된다', () => {
    const onChargeTokens = vi.fn();
    render(
      <PackageBillingSummary
        agreePenalty={{ agreed: true, buyer: { is_business: false } }}
        appliedCredits={0}
        basePrice={50000}
        discountAmount={0}
        discountRate={0}
        finalPrice={50000}
        invalid={false}
        isChargingTokens={true}
        onAgreePenaltyChange={vi.fn()}
        onChargeTokens={onChargeTokens}
        onSubscribe={vi.fn()}
        selectedPackage={{ id: 'pkg-1', name: '테스트 패키지', tokens: 10000, price: 15000, desc: '설명' }}
        serviceCredits={0}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
      />
    );
    const chargeBtn = screen.getByRole('button', { name: /결제 진행 중/ });
    expect(chargeBtn).toHaveProperty('disabled', true);
    fireEvent.click(chargeBtn);
    expect(onChargeTokens).not.toHaveBeenCalled();
  });
});
