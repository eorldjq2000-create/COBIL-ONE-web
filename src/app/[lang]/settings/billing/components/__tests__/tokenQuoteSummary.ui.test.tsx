// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { V2Error } from '@/lib/v2/client';
import { TokenQuoteSummary } from '../TokenQuoteSummary';

const { mockV2Fetch } = vi.hoisted(() => ({ mockV2Fetch: vi.fn() }));
vi.mock('@/lib/v2/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/v2/client')>()),
  v2Fetch: mockV2Fetch,
}));

describe('TokenQuoteSummary UI', () => {
  const t = (k: string) => k;
  const formatCurrency = (v: number) => `${v}원`;
  const quoteBase = {
    quantity: 300, unitPriceMilli: 1500, discountRate: 0,
    supplyKrw: '409', vatKrw: '41', totalKrw: '450',
    currency: 'KRW' as const, cheaperQuantity: null,
  };

  beforeEach(() => { vi.clearAllMocks(); mockV2Fetch.mockReset(); });
  afterEach(() => { cleanup(); });

  it('U1: 견적 금액, 부가세, 잔액 표시 및 충전 버튼 활성화', async () => {
    mockV2Fetch.mockResolvedValueOnce(quoteBase);
    render(
      <TokenQuoteSummary
        quantity={300} balance={1200} onQuantityChange={vi.fn()} onCharge={vi.fn()}
        isCharging={false} formatCurrency={formatCurrency} t={t}
      />
    );
    await waitFor(() => {
      expect(screen.getByText('450원')).toBeDefined();
      expect(screen.getByText('409원')).toBeDefined();
      expect(screen.getByText('41원')).toBeDefined();
      expect(screen.getByText('현재 잔액 1,200개')).toBeDefined();
      expect((screen.getByRole('button', { name: '즉시 충전하기' }) as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it('U2: 더 저렴한 수량 버튼 클릭 시 onQuantityChange 호출', async () => {
    mockV2Fetch.mockResolvedValueOnce({ ...quoteBase, quantity: 4900, cheaperQuantity: 5000 });
    const onQuantityChange = vi.fn();
    render(
      <TokenQuoteSummary
        quantity={4900} balance={1200} onQuantityChange={onQuantityChange} onCharge={vi.fn()}
        isCharging={false} formatCurrency={formatCurrency} t={t}
      />
    );
    const suggestBtn = await screen.findByRole('button', { name: '5,000개로 바꾸기' });
    fireEvent.click(suggestBtn);
    expect(onQuantityChange).toHaveBeenCalledWith(5000);
  });

  it('U3: 에러 발생 시 role="alert" 표시 및 충전 비활성화', async () => {
    mockV2Fetch.mockRejectedValueOnce(
      new V2Error(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요')
    );
    const onCharge = vi.fn();
    render(
      <TokenQuoteSummary
        quantity={150} balance={1200} onQuantityChange={vi.fn()} onCharge={onCharge}
        isCharging={false} formatCurrency={formatCurrency} t={t}
      />
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('수량은 100개 단위로 100개 이상 입력해 주세요');
    const chargeBtn = screen.getByRole('button', { name: '즉시 충전하기' }) as HTMLButtonElement;
    expect(chargeBtn.disabled).toBe(true);
    fireEvent.click(chargeBtn);
    expect(onCharge).not.toHaveBeenCalled();
  });

  it('U4: 즉시 충전 버튼 클릭 시 onCharge 호출', async () => {
    mockV2Fetch.mockResolvedValueOnce(quoteBase);
    const onCharge = vi.fn();
    render(
      <TokenQuoteSummary
        quantity={300} balance={1200} onQuantityChange={vi.fn()} onCharge={onCharge}
        isCharging={false} formatCurrency={formatCurrency} t={t}
      />
    );
    await waitFor(() => {
      expect((screen.getByRole('button', { name: '즉시 충전하기' }) as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: '즉시 충전하기' }));
    expect(onCharge).toHaveBeenCalledTimes(1);
  });

  it('U5: isCharging={true} 일 때 로딩 텍스트 및 버튼 비활성화', async () => {
    mockV2Fetch.mockResolvedValueOnce(quoteBase);
    render(
      <TokenQuoteSummary
        quantity={300} balance={1200} onQuantityChange={vi.fn()} onCharge={vi.fn()}
        isCharging={true} formatCurrency={formatCurrency} t={t}
      />
    );
    const loadingBtn = (await screen.findByRole('button', { name: '결제 진행 중...' })) as HTMLButtonElement;
    expect(loadingBtn.disabled).toBe(true);
  });

  it('모바일 터치 크기: 바꾸기 버튼 min-h-11, 충전 버튼 w-full', async () => {
    mockV2Fetch.mockResolvedValueOnce({ ...quoteBase, quantity: 4900, cheaperQuantity: 5000 });
    render(
      <TokenQuoteSummary
        quantity={4900} balance={1200} onQuantityChange={vi.fn()} onCharge={vi.fn()}
        isCharging={false} formatCurrency={formatCurrency} t={t}
      />
    );
    const suggestBtn = await screen.findByRole('button', { name: '5,000개로 바꾸기' });
    expect(suggestBtn.className).toContain('min-h-11');
    const chargeBtn = screen.getByRole('button', { name: '즉시 충전하기' });
    expect(chargeBtn.className).toContain('w-full');
  });
});
