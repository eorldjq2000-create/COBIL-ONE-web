// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { QmsSpecsTab } from '../tabs/QmsSpecsTab';
import { QmsNcrsTab } from '../tabs/QmsNcrsTab';
import { QmsCapasTab } from '../tabs/QmsCapasTab';
import { QmsHoldsTab } from '../tabs/QmsHoldsTab';
import { QmsConcessionModal } from '../modals/QmsConcessionModal';
import '@/lib/v2/__tests__/idem_b6.ui.test';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/components/common/confirm/useConfirm', () => ({
  useConfirm: () => () => Promise.resolve(true),
  default: () => () => Promise.resolve(true),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('QMS Spec, NCR, CAPA & Holds UI v2 integration', () => {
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

  it('QmsConcessionModal: sends from and to in transition body', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'insp-1', status: 'CONCESSION' }, 200));
    render(<QmsConcessionModal isOpen={true} onClose={vi.fn()} inspection={{ id: 'insp-1', document_no: 'QI-001', status: 'IN_PROGRESS', defect_count: 2 }} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '조립 공차 분석 결과 기능상 이상이 없음을 확인하여 현장 사용 승인함' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '특채 승인 확정' })); });

    await waitFor(() => { expect(fetchMock).toHaveBeenCalled(); });
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/v2/r/quality-inspections/insp-1/transition'));
    expect(call).toBeDefined();
    expect(JSON.parse(String(call![1]?.body))).toEqual({ from: 'IN_PROGRESS', to: 'CONCESSION' });
  });

  it('QmsCapasTab: sends from and to when transitioning CAPA', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/capas/capa-1/transition')) return jsonResponse({ id: 'capa-1', status: 'IMPLEMENTED', row_version: 2 });
      return jsonResponse({ rows: [{ id: 'capa-1', document_no: 'CAPA-001', status: 'OPEN', root_cause: '원인', action_plan: '조치', row_version: 1 }] });
    });

    render(<QmsCapasTab />);
    await waitFor(() => { expect(screen.getByText('CAPA-001')).toBeTruthy(); });
    fireEvent.click(screen.getByText('CAPA-001'));

    fireEvent.click(screen.getByText('다음 단계: IMPLEMENTED'));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/v2/r/capas/capa-1/transition'));
      expect(call).toBeDefined();
      expect(JSON.parse(String(call![1]?.body))).toEqual({ from: 'OPEN', to: 'IMPLEMENTED' });
    });
  });

  it('QmsHoldsTab: displays RELEASED and disables release button when released_at exists', () => {
    const mockHolds = [{ id: 'hold-1', lot_id: 'LOT-001', hold_number: 'HLD-001', reason: '불량', released_at: '2026-11-10T12:00:00Z' }];
    render(<QmsHoldsTab holds={mockHolds} onReleaseHold={vi.fn()} />);
    expect(screen.getByText('RELEASED (해제)')).toBeTruthy();
    expect((screen.getByRole('button', { name: /격리 해제/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('QmsSpecsTab: deactivates spec with valid_to and row_version', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/quality-specs/spec-1')) return jsonResponse({ id: 'spec-1', valid_to: '2026-11-10', row_version: 2 });
      if (url.includes('/api/v2/r/quality-specs')) return jsonResponse({ rows: [{ id: 'spec-1', item_id: 'item-1', revision: 'A', valid_from: '2026-01-01', valid_to: null, status: 'DRAFT', row_version: 1 }] });
      if (url.includes('/api/v2/r/items')) return jsonResponse({ rows: [{ id: 'item-1', name: '품목A' }] });
      return jsonResponse({ rows: [] });
    });

    render(<QmsSpecsTab onOpenCreateSpec={vi.fn()} />);
    await waitFor(() => { expect(screen.getByText('품목A')).toBeTruthy(); });

    fireEvent.click(screen.getByTitle('사용 중지'));
    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/v2/r/quality-specs/spec-1'));
      expect(patchCall).toBeDefined();
      const body = JSON.parse(String(patchCall![1]?.body));
      expect(body.row_version).toBe(1);
      expect(body.valid_to).toBeDefined();
    });
  });
});
