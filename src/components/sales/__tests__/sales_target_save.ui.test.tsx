// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => String(n) }) }));
vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(async () => ({ targets: { target: '0', achieved: '0', rate: 0 } })),
  v2List: vi.fn(async () => ({ rows: [], total: 0 })),
  v2Mutate: vi.fn(async () => ({})),
}));

import { v2List, v2Mutate } from '@/lib/v2/client';
import SalesTargetCard from '../SalesTargetCard';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-20T03:00:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(v2Mutate).mockClear();
  vi.mocked(v2List).mockClear();
});

async function save(value: string) {
  render(<SalesTargetCard role="master" />);
  fireEvent.click(await screen.findByRole('button', { name: '목표 설정' }));
  fireEvent.change(screen.getByPlaceholderText('목표 금액 입력 (원)'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: '저장' }));
  await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
}

describe('PGR130 영업 목표 저장', () => {
  it('같은 달 목표가 없으면 target_year·target_period·문자열 금액으로 등록한다', async () => {
    await save('5000000');
    expect(v2List).toHaveBeenCalledWith('sales-targets', { limit: 1, filters: { target_year: 2026, target_period: '2026-11' } });
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/sales-targets');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ target_year: 2026, target_period: '2026-11', target_amount_krw: '5000000' });
  });

  it('같은 달 목표가 있으면 그 행을 row_version 으로 PATCH 한다', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({ rows: [{ id: 'st-1', row_version: '4' }], total: 1 } as never);
    await save('7000000');
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/sales-targets/st-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ target_amount_krw: '7000000', row_version: '4' });
  });
});
