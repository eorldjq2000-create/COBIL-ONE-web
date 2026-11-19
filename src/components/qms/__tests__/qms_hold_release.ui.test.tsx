// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('../useQmsData', () => ({
  useQmsData: () => ({
    inspections: [],
    ncrs: [],
    holds: [],
    loading: false,
    error: null,
    holdsError: false,
    fetchQmsData: vi.fn(),
  }),
}));

import { v2Mutate } from '@/lib/v2/client';
import { QmsHoldsTab } from '../tabs/QmsHoldsTab';
import { useQmsDashboard } from '../useQmsDashboard';

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR125 LOT 보류 해제', () => {
  it('해제 버튼은 보류 행의 row_version 을 함께 넘긴다', () => {
    const onReleaseHold = vi.fn();
    render(
      <QmsHoldsTab
        holds={[{ id: 'hold-1', lot_id: 'LOT-001', hold_number: 'HLD-001', reason: '불량', released_at: null, row_version: '3' }]}
        onReleaseHold={onReleaseHold}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /격리 해제/i }));
    expect(onReleaseHold).toHaveBeenCalledWith('LOT-001', 'hold-1', '3');
  });

  it('해제 요청은 오프셋 있는 시각과 row_version 만 보낸다', async () => {
    const { result } = renderHook(() => useQmsDashboard({ onSpecSaved: vi.fn() }));
    await act(async () => {
      await result.current.handleReleaseHold('LOT-001', 'hold-1', '3');
    });
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/quality-holds/hold-1');
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body);
    expect(body.row_version).toBe('3');
    expect(body.released_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    expect(Object.keys(body).sort()).toEqual(['released_at', 'row_version']);
  });
});
