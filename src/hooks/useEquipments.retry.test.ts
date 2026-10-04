import { describe, expect, it, vi } from 'vitest';
import { executeFlushShots, FlushContext } from './useEquipments';

describe('useEquipments retry behavior (UX-403)', () => {
  it('403: 재시도 타이머 미등록, 1회 안내, 대기열 유지 및 권한 없음 상태 표시', async () => {
    const memoryBuffer = { eq1: 5 };
    const queuePuts: { equipmentId: string; shots: number; status?: string }[] = [];
    const queueDeletes: string[][] = [];

    const mockEdgeDb = {
      shotsQueue: {
        put: vi.fn(async (item) => {
          queuePuts.push(item);
        }),
        bulkDelete: vi.fn(async (keys) => {
          queueDeletes.push(keys);
        }),
      },
    };

    const scheduleRetry = vi.fn();
    const toastError = vi.fn();
    const toastSuccess = vi.fn();

    const apiFetch = vi.fn(async () => ({
      ok: false,
      status: 403,
    }));

    const ctx: FlushContext = {
      memoryBuffer,
      company_code: 'TEST_CO',
      apiFetch,
      edgeDb: mockEdgeDb,
      t: (key: string) => key,
      toast: {
        error: toastError,
        success: toastSuccess,
      },
      state: {
        permissionDenied: false,
        permissionWarned: false,
        retryTimer: null,
      },
      scheduleRetry,
    };

    // 1차 동기화 시도 (403 발생)
    const result1 = await executeFlushShots(ctx);

    expect(result1).toBe(false);
    expect(scheduleRetry).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(
      '설비 샷수를 기록할 권한이 없습니다. 생산 담당자에게 요청하세요.'
    );
    expect(ctx.state.permissionDenied).toBe(true);
    expect(ctx.state.permissionWarned).toBe(true);
    expect(memoryBuffer.eq1).toBe(5);
    expect(queuePuts).toEqual([
      { equipmentId: 'eq1', shots: 5, status: '권한 없음' },
    ]);
    expect(queueDeletes).toHaveLength(0);

    // 2차 동기화 시도 (이미 권한 없음 상태이므로 재시도 차단 및 토스트 중복 방지)
    const result2 = await executeFlushShots(ctx);

    expect(result2).toBe(false);
    expect(scheduleRetry).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it('500: 기존 재시도 타이머 등록 유지 및 대기열 보존', async () => {
    const memoryBuffer = { eq1: 3 };
    const queuePuts: { equipmentId: string; shots: number; status?: string }[] = [];
    const queueDeletes: string[][] = [];

    const mockEdgeDb = {
      shotsQueue: {
        put: vi.fn(async (item) => {
          queuePuts.push(item);
        }),
        bulkDelete: vi.fn(async (keys) => {
          queueDeletes.push(keys);
        }),
      },
    };

    const scheduleRetry = vi.fn();
    const toastError = vi.fn();
    const toastSuccess = vi.fn();

    const apiFetch = vi.fn(async () => ({
      ok: false,
      status: 500,
    }));

    const ctx: FlushContext = {
      memoryBuffer,
      company_code: 'TEST_CO',
      apiFetch,
      edgeDb: mockEdgeDb,
      t: (key: string) => key,
      toast: {
        error: toastError,
        success: toastSuccess,
      },
      state: {
        permissionDenied: false,
        permissionWarned: false,
        retryTimer: null,
      },
      scheduleRetry,
    };

    const result = await executeFlushShots(ctx);

    expect(result).toBe(false);
    expect(scheduleRetry).toHaveBeenCalledTimes(1);
    expect(scheduleRetry).toHaveBeenCalledWith(10000);
    expect(toastError).not.toHaveBeenCalled();
    expect(ctx.state.permissionDenied).toBe(false);
    expect(memoryBuffer.eq1).toBe(3);
    expect(queueDeletes).toHaveLength(0);
  });
});
