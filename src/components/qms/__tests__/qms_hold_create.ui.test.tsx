// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('../useQmsData', () => ({
  useQmsData: () => ({ inspections: [], ncrs: [], holds: [], loading: false, error: null, holdsError: false, fetchQmsData: vi.fn() }),
}));

import { v2Mutate } from '@/lib/v2/client';
import { useQmsDashboard } from '../useQmsDashboard';

afterEach(() => {
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR130 LOT 보류 등록', () => {
  it('보류 등록 placed_at 은 시각대가 붙은 ISO 시각이다', async () => {
    const { result } = renderHook(() => useQmsDashboard({ onSpecSaved: vi.fn() }));
    act(() => { result.current.setHoldForm({ lot_id: 'lot-1', hold_qty: 1, reason: '불량' }); });
    await act(async () => { await result.current.handleHoldLot({ preventDefault: () => {} } as never); });
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/quality-holds');
    const body = JSON.parse(init.body);
    expect(body.lot_id).toBe('lot-1');
    expect(body.placed_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  });
});
