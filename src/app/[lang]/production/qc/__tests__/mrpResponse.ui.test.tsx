// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import MrpCreateProductionOrderButton from '../../mrp/components/MrpCreateProductionOrderButton';

const { v2Fetch } = vi.hoisted(() => ({ v2Fetch: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({ v2Fetch }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { company_code: 'COMP-A', branch: 'HQ' } }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/utils/permissions', () => ({ hasPermission: () => true }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const defaultProps = { bomId: 'bom-1', quantity: 10, dueDate: '2026-12-31', runId: 'run-1' };

describe('MRP production-order response errors and idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('(a) 비JSON 502 응답 — 서버 응답 해석 불가 토스트를 1회 표시하고 disabled되지 않는다', async () => {
    v2Fetch.mockRejectedValueOnce(Object.assign(new Error('Request failed (502)'), { status: 502, code: 'HTTP_502' }));
    render(<MrpCreateProductionOrderButton {...defaultProps} />);

    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('서버 응답을 해석할 수 없습니다. 다시 시도하세요.');
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(0);
    expect(button.disabled).toBe(false);
    expect(v2Fetch).toHaveBeenCalledTimes(1);

    const [path, init] = v2Fetch.mock.calls[0];
    expect(path).toBe('/api/v2/r/production-orders');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.item_id).toBe('bom-1');
    expect(body.bom_id).toBe('bom-1');
    expect(body.planned_quantity).toBe('10');
    expect(body.due_date).toBe('2026-12-31');
  });

  it('(b) 같은 runId 로 다시 시도 — 첫 POST 실패 후 재시도 시 동일한 Idempotency-Key 헤더 유지', async () => {
    v2Fetch
      .mockRejectedValueOnce(Object.assign(new Error('서버 오류'), { status: 500, code: 'INTERNAL', message: '서버 오류' }))
      .mockResolvedValueOnce({ id: 'po-1' });

    render(<MrpCreateProductionOrderButton {...defaultProps} />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledTimes(1);
      expect(button.disabled).toBe(false);
    });

    fireEvent.click(button);
    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledTimes(2);
      expect(toast.success).toHaveBeenCalledTimes(1);
    });

    const key1 = v2Fetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
    const key2 = v2Fetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];
    expect(key1).toBeTruthy();
    expect(typeof key1).toBe('string');
    expect(key1).toBe(key2);
  });

  it('(c) runId 가 바뀌면 새 키 — rerender 로 runId 변경 시 새로운 Idempotency-Key 생성', async () => {
    v2Fetch.mockResolvedValueOnce({ id: 'po-1' }).mockResolvedValueOnce({ id: 'po-2' });

    const { rerender } = render(<MrpCreateProductionOrderButton {...defaultProps} />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledTimes(1);
    });

    rerender(<MrpCreateProductionOrderButton {...defaultProps} runId="run-2" />);
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });

    fireEvent.click(button);
    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledTimes(2);
    });

    const key1 = v2Fetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
    const key2 = v2Fetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);
  });

  it('(d) 409 응답 — toast.info 1회 호출 및 toast.error 0회', async () => {
    v2Fetch.mockRejectedValueOnce(Object.assign(new Error('이미 생성된 생산지시입니다'), { status: 409, code: 'CONFLICT' }));
    render(<MrpCreateProductionOrderButton {...defaultProps} />);

    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(toast.info).toHaveBeenCalledTimes(1);
    });
    expect(toast.error).toHaveBeenCalledTimes(0);
  });

  it('(e) 성공 — toast.success 1회 및 버튼이 생성 완료로 비활성화', async () => {
    v2Fetch.mockResolvedValueOnce({ id: 'po-1' });
    render(<MrpCreateProductionOrderButton {...defaultProps} />);

    const button = screen.getByRole('button') as HTMLButtonElement;
    fireEvent.click(button);

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
      expect(button.disabled).toBe(true);
    });
  });
});
