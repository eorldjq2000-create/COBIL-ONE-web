// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({ row_version: '4' })) }));

import { v2Mutate } from '@/lib/v2/client';
import SampleDetailModal from '../SampleDetailModal';
import SampleStatusBadge from '../SampleStatusBadge';

const base = { id: 's-1', sample_no: 'SR-1', client_name: '거래처', items: [], request_date: '2026-11-20' };

function open(status: string) {
  const onStatusChanged = vi.fn();
  render(<SampleDetailModal sample={{ ...base, status } as any} isOpen onClose={vi.fn()} onStatusChanged={onStatusChanged} />);
  return onStatusChanged;
}

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

describe('PGR128 샘플 상태 변경', () => {
  it('작성 상태는 샘플 요청 버튼으로 DRAFT→REQUESTED 전이를 보낸다', async () => {
    const changed = open('DRAFT');
    fireEvent.click(screen.getByRole('button', { name: '샘플 요청' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'DRAFT', to: 'REQUESTED' }) });
  });

  it('출고 확정은 REQUESTED→SHIPPED 전이 한 번만 보낸다', async () => {
    const changed = open('REQUESTED');
    fireEvent.click(screen.getByRole('button', { name: '출고 확정' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'REQUESTED', to: 'SHIPPED' }) });
  });

  it('확인은 SHIPPED→CLOSED 전이 뒤 전이 응답의 row_version 으로 결과 메모를 PATCH 한다', async () => {
    const changed = open('SHIPPED');
    fireEvent.click(screen.getByRole('button', { name: '확인' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledTimes(2);
    expect(vi.mocked(v2Mutate).mock.calls[0]).toEqual(['/api/v2/r/sample-requests/s-1/transition', { method: 'POST', body: JSON.stringify({ from: 'SHIPPED', to: 'CLOSED' }) }]);
    expect(vi.mocked(v2Mutate).mock.calls[1]).toEqual(['/api/v2/r/sample-requests/s-1', { method: 'PATCH', body: JSON.stringify({ memo: 'Result: ACCEPTED', row_version: '4' }) }]);
  });

  it('전이가 실패하면 결과 메모를 보내지 않고 오류를 보인다', async () => {
    vi.mocked(v2Mutate).mockRejectedValueOnce(new Error('409'));
    const changed = open('SHIPPED');
    fireEvent.click(screen.getByRole('button', { name: '반려' }));
    expect(await screen.findByText('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요')).toBeTruthy();
    expect(v2Mutate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/r/sample-requests/s-1/transition');
    expect(changed).not.toHaveBeenCalled();
  });

  it('출고 상태에서 회수 버튼은 SHIPPED→RETURNED 전이를 보낸다', async () => {
    const changed = open('SHIPPED');
    fireEvent.click(screen.getByRole('button', { name: '회수' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/sample-requests/s-1/transition', {
      method: 'POST',
      body: JSON.stringify({ from: 'SHIPPED', to: 'RETURNED' }),
    });
  });

  it('작성 상태 뱃지는 작성으로 보인다', () => {
    render(<SampleStatusBadge status={'DRAFT' as any} />);
    expect(screen.getByText('작성')).toBeTruthy();
  });
});
