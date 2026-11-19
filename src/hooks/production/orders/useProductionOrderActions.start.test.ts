// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from 'sonner';
import { useProductionOrderActions } from './useProductionOrderActions';

const apiFetch = vi.fn();
const loadAll = vi.fn(async () => {});
const props = () => ({
  appUser: { company_code: 'C1' },
  boms: [],
  warehouses: [],
  apiFetch,
  loadAll,
  orderForm: {},
  setOrderForm: vi.fn(),
  setShowOrderForm: vi.fn(),
  setShowOrderMoveModal: vi.fn(),
  orderIdempotencyKey: 'order-key',
});

describe('PGR123 생산 시작 요청', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    loadAll.mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it('계획 상태 오더의 시작은 범용 전이에 from PLANNED·to IN_PROGRESS 를 보낸다', async () => {
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ status: 'IN_PROGRESS' }) });
    const { result } = renderHook(() => useProductionOrderActions(props() as any));
    await act(async () => {
      await result.current.handleStatusChange({ id: 'o-1' }, 'PLANNED');
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe('/api/v2/r/production-orders/o-1/transition');
    expect(JSON.parse(init.body)).toEqual({ from: 'PLANNED', to: 'IN_PROGRESS' });
    expect(init.headers['Idempotency-Key']).toEqual(expect.any(String));
    expect(loadAll).toHaveBeenCalledTimes(1);
  });

  it('서버가 거절하면 오류 본문의 message 를 알린다', async () => {
    apiFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: { code: 'TRANSITION_NOT_ALLOWED', message: '허용되지 않은 상태 전이입니다' } }),
    });
    const { result } = renderHook(() => useProductionOrderActions(props() as any));
    await act(async () => {
      await result.current.handleStatusChange({ id: 'o-2' }, 'PLANNED');
    });
    expect(toast.error).toHaveBeenCalledWith('허용되지 않은 상태 전이입니다');
    expect(loadAll).not.toHaveBeenCalled();
  });
});
