// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { role: 'master' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Mutate: vi.fn(async () => ({})) }));
vi.mock('@/lib/v2/authFetch', () => ({ v2AuthFetch: vi.fn() }));

import { v2Mutate } from '@/lib/v2/client';
import { CrmCustomersTab } from '../CrmCustomersTab';
import { CrmLeadsTab } from '../CrmLeadsTab';

const customerRow = { id: 'p-1', party_code: 'PT-1', legal_name: '(주)가나', tax_number: '1234567890', row_version: '2' };

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
  vi.restoreAllMocks();
});

describe('PGR126 CRM 삭제·수정', () => {
  it('고객사 삭제는 범용 취소 경로에 사유를 보낸다', async () => {
    render(<CrmCustomersTab customers={[customerRow]} canWrite onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByTitle('삭제'));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/parties/p-1/cancel', { method: 'POST', body: JSON.stringify({ reason: '고객사 삭제' }) });
  });

  it('고객사 수정은 party_code 없이 목록 행의 row_version 을 보낸다', async () => {
    render(<CrmCustomersTab customers={[customerRow]} canWrite onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByTitle('수정'));
    fireEvent.click(await screen.findByRole('button', { name: '저장' }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    const [url, init] = vi.mocked(v2Mutate).mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect(url).toBe('/api/v2/r/parties/p-1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ row_version: '2', legal_name: '(주)가나', trade_name: '(주)가나', tax_number: '1234567890' });
  });

  it('리드 삭제는 범용 취소 경로에 사유를 보낸다', async () => {
    render(
      <CrmLeadsTab
        leads={[{ id: 'lead-1', lead_number: 'L-1', company_name: '가나상사', contact_name: '홍길동', status: 'NEW' }]}
        canWrite
        onRefresh={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(v2Mutate).toHaveBeenCalledWith('/api/v2/r/crm-leads/lead-1/cancel', { method: 'POST', body: JSON.stringify({ reason: '리드 삭제' }) });
  });
});
