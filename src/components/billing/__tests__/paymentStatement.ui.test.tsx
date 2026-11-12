import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { PaymentStatementPrint } from '../PaymentStatementPrint';
import { PaymentConfirmationDoc } from '../PaymentConfirmationDoc';
import { v2List } from '@/lib/v2/client';

vi.mock('@/lib/v2/client', () => ({
  v2List: vi.fn(),
}));

const t = (k: string) => k;
const formatCurrency = (v: number) => `${new Intl.NumberFormat('ko-KR').format(v)}원`;

describe('paymentStatement UI Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-12T03:00:00Z'));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('U1 v2List rows 렌더: 행 2개, 합계에 110,000원 포함', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [
        { id: '1', status: 'PAID', amount_krw: 110000, paid_at: '2026-03-02T01:00:00Z' },
        { id: '2', status: 'REFUNDED', amount_krw: 33000, paid_at: '2026-04-02T01:00:00Z' },
        { id: '3', status: 'FAILED', amount_krw: 50000, paid_at: '2026-05-02T01:00:00Z' },
      ],
      limit: 200,
      offset: 0,
    } as any);

    render(
      <PaymentStatementPrint
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByTestId('statement-row').length).toBe(2);
    });

    const totalEl = screen.getByTestId('statement-total');
    expect(totalEl.textContent).toContain('110,000원');
  });

  it('U2 시작일이 종료일보다 늦으면 오류 문구 표시 및 인쇄 버튼 disabled', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [],
      limit: 200,
      offset: 0,
    } as any);

    render(
      <PaymentStatementPrint
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    const fromInput = screen.getByLabelText('시작일');
    fireEvent.change(fromInput, { target: { value: '2026-12-01' } });

    expect(screen.getByText('시작일이 종료일보다 늦습니다')).toBeDefined();
    const printBtn = screen.getByRole('button', { name: /인쇄/ }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(true);
  });

  it('U3 인쇄 버튼 클릭 시 window.print 1회 호출', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [
        { id: '1', status: 'PAID', amount_krw: 110000, paid_at: '2026-03-02T01:00:00Z' },
      ],
      limit: 200,
      offset: 0,
    } as any);

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <PaymentStatementPrint
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByTestId('statement-row').length).toBe(1);
    });

    const printBtn = screen.getByRole('button', { name: /인쇄/ }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(false);
    fireEvent.click(printBtn);

    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('U4 document.body 바로 아래 .print-root 요소 존재', () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [],
      limit: 200,
      offset: 0,
    } as any);

    render(
      <PaymentStatementPrint
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    const printRoot = document.body.querySelector(':scope > .print-root');
    expect(printRoot).not.toBeNull();
  });

  it('U5 PaymentConfirmationDoc 렌더 시 body 바로 아래 .print-root 존재', () => {
    render(
      <PaymentConfirmationDoc
        payment={{ amount_krw: 110000, paid_at: '2026-03-02T01:00:00Z' }}
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    const printRoot = document.body.querySelector(':scope > .print-root');
    expect(printRoot).not.toBeNull();
  });

  it('U6 닫기 버튼 클릭 시 onClose 1회 호출', () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [],
      limit: 200,
      offset: 0,
    } as any);

    const onClose = vi.fn();
    render(
      <PaymentStatementPrint
        onClose={onClose}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    const closeBtn = screen.getByRole('button', { name: '닫기' });
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('U7 빈 목록일 때 안내 문구 노출 및 인쇄 버튼 disabled', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({
      rows: [],
      limit: 200,
      offset: 0,
    } as any);

    render(
      <PaymentStatementPrint
        onClose={vi.fn()}
        t={t}
        formatCurrency={formatCurrency}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('이 기간에 결제 내역이 없습니다')).toBeDefined();
    });

    const printBtn = screen.getByRole('button', { name: /인쇄/ }) as HTMLButtonElement;
    expect(printBtn.disabled).toBe(true);
  });
});
