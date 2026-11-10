// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from './fixtures';
import EdiCarrierMapTab from '@/components/SCM/edi/EdiCarrierMapTab';
import { QmsConcessionModal } from '@/components/qms/modals/QmsConcessionModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01', company_id: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('PGR38-ID6 Bundle 6 Idempotency Tests', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('EdiCarrierMapTab: retry after failure reuses Idempotency-Key, subsequent action generates new key', async () => {
    const partner = {
      partner_id: 'partner-uuid-1',
      client_id: 'client-1',
      client_name: '테스트',
      transport: 'PORTAL' as const,
      sender_id: 'S1',
      receiver_id: 'R1',
      format: 'X12_004010' as const,
      require_lot: false,
      status: 'TEST' as const,
      rev: 1,
      row_version: 1,
      carrier_map: { CJ: '04' },
    };

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'INVALID_INPUT', message: '테스트 에러' } }, 400))
      .mockResolvedValueOnce(jsonResponse({ id: 'partner-uuid-1', row_version: 2 }, 200))
      .mockResolvedValueOnce(jsonResponse({ id: 'partner-uuid-1', row_version: 3 }, 200));

    const { getByRole } = render(
      <EdiCarrierMapTab partner={partner} canEdit={true} />
    );

    const saveButton = getByRole('button', { name: '저장' });

    // 1st click -> fails (400)
    await act(async () => {
      fireEvent.click(saveButton);
    });

    await waitFor(() => {
      expect(screen.getByText('입력값이 올바르지 않습니다')).toBeTruthy();
    });

    // 2nd click -> succeeds (200, retry with same data)
    await act(async () => {
      fireEvent.click(saveButton);
    });

    await waitFor(() => {
      expect(screen.getByText('저장되었습니다')).toBeTruthy();
    });

    const calls = fetchMock.mock.calls.filter(([url, init]) =>
      String(url).includes('/api/v2/r/edi-partners/partner-uuid-1') && init?.method === 'PATCH'
    );
    expect(calls.length).toBe(2);

    const key1 = new Headers(calls[0][1]?.headers).get('Idempotency-Key');
    const key2 = new Headers(calls[1][1]?.headers).get('Idempotency-Key');

    // (c) non-empty key
    expect(key1).toBeTruthy();
    expect(typeof key1).toBe('string');
    // (a) key re-used after failure
    expect(key1).toBe(key2);

    // 3rd click -> after success, new action generates a new key
    await act(async () => {
      fireEvent.click(saveButton);
    });

    await waitFor(() => {
      const allCalls = fetchMock.mock.calls.filter(([url, init]) =>
        String(url).includes('/api/v2/r/edi-partners/partner-uuid-1') && init?.method === 'PATCH'
      );
      expect(allCalls.length).toBe(3);
    });

    const callsAfterSuccess = fetchMock.mock.calls.filter(([url, init]) =>
      String(url).includes('/api/v2/r/edi-partners/partner-uuid-1') && init?.method === 'PATCH'
    );
    const key3 = new Headers(callsAfterSuccess[2][1]?.headers).get('Idempotency-Key');

    // (b) new key generated after success
    expect(key3).toBeTruthy();
    expect(key3).not.toBe(key2);
  });

  it('QmsConcessionModal: retry after failure reuses Idempotency-Key, subsequent action generates new key', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: { code: 'INVALID_INPUT', message: '테스트 에러 발생' } }, 400))
      .mockResolvedValueOnce(jsonResponse({ id: 'insp-1', status: 'CONCESSION' }, 200))
      .mockResolvedValueOnce(jsonResponse({ id: 'insp-2', status: 'CONCESSION' }, 200));

    const { rerender } = render(
      <QmsConcessionModal
        isOpen={true}
        onClose={vi.fn()}
        inspection={{ id: 'insp-1', document_no: 'QI-001', status: 'IN_PROGRESS', defect_count: 2 }}
      />
    );

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '조립 공차 분석 결과 기능상 이상이 없음을 확인하여 현장 사용 승인함' },
    });

    const approveButton = screen.getByRole('button', { name: '특채 승인 확정' });

    // 1st click -> fails (400)
    await act(async () => {
      fireEvent.click(approveButton);
    });

    await waitFor(() => {
      expect(screen.getByText('테스트 에러 발생')).toBeTruthy();
    });

    // 2nd click -> succeeds (200, retry with same reason)
    await act(async () => {
      fireEvent.click(approveButton);
    });

    const calls = fetchMock.mock.calls.filter(([url, init]) =>
      String(url).includes('/api/v2/r/quality-inspections/insp-1/transition') && init?.method === 'POST'
    );
    expect(calls.length).toBe(2);

    const key1 = new Headers(calls[0][1]?.headers).get('Idempotency-Key');
    const key2 = new Headers(calls[1][1]?.headers).get('Idempotency-Key');

    // (c) non-empty key
    expect(key1).toBeTruthy();
    expect(typeof key1).toBe('string');
    // (a) key re-used after failure
    expect(key1).toBe(key2);

    // Reopen modal to simulate a new subsequent concession flow
    rerender(
      <QmsConcessionModal
        isOpen={true}
        onClose={vi.fn()}
        inspection={{ id: 'insp-2', document_no: 'QI-002', status: 'IN_PROGRESS', defect_count: 1 }}
      />
    );

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '두 번째 특채 사유 입력 테스트 확인용 문구입니다.' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '특채 승인 확정' }));
    });

    const calls3 = fetchMock.mock.calls.filter(([url, init]) =>
      String(url).includes('/transition') && init?.method === 'POST'
    );
    expect(calls3.length).toBe(3);

    const key3 = new Headers(calls3[2][1]?.headers).get('Idempotency-Key');

    // (b) new key generated after success/reset
    expect(key3).toBeTruthy();
    expect(key3).not.toBe(key2);
  });
});
